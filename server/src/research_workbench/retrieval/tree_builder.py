"""Deterministic, source-addressable L0–L3 trees; no model or network calls.

JSON Pointers address original values (including rich-text arrays). Chunk offsets
address the rendered value at that pointer. Source IDs are copied verbatim, never
inferred from citation labels. Branches contain metadata, not retained excerpts.
"""

from __future__ import annotations

import hashlib
import json
import math
import re
import unicodedata
from collections import defaultdict
from collections.abc import Iterator, Mapping, Sequence
from copy import deepcopy
from dataclasses import dataclass, field, replace
from types import MappingProxyType
from typing import Any, Literal

RetentionClass = Literal["metadata", "source_excerpt", "user_summary", "user_note"]
TOKENIZER_VERSION = "cjk_bigram_v1"
_CJK = "\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\U00020000-\U000323af\u3040-\u30ff\uac00-\ud7af"
_UNITS = re.compile(
    rf"[{_CJK}]|[A-Za-z0-9_]+(?:[.\-:/][A-Za-z0-9_]+)*|[^\W\d_]+|[^\w\s]", re.UNICODE
)
_SEARCH = re.compile(rf"[{_CJK}]+|[a-z0-9_]+(?:[.\-:/][a-z0-9_]+)*|[^\W\d_]+", re.UNICODE)
_IS_CJK = re.compile(rf"[{_CJK}]\Z")


def _unit_cost(unit: str) -> int:
    if _IS_CJK.fullmatch(unit):
        return 1
    if unit.isascii() and (unit[0].isalnum() or unit[0] == "_"):
        return max(1, math.ceil(len(unit) / 4))
    # A Unicode scalar must remain indivisible even with a one-token budget.
    return max(1, len(unit))


def estimate_tokens(text: str) -> int:
    """Fast estimate: one per CJK character, roughly four ASCII bytes/token.

    This is a sizing heuristic, not a model tokenizer. Transport input ceilings
    separately use a conservative byte bound to prevent oversized requests.
    """
    return sum(_unit_cost(match.group()) for match in _UNITS.finditer(text))


def build_routing_summary(text: str, max_tokens: int = 48) -> str:
    """Take a normalized prefix, never cutting an English word or CJK character."""
    if type(max_tokens) is not int or max_tokens < 0:
        raise ValueError("max_tokens must be a nonnegative integer")
    normalized = " ".join(text.split())
    used = end = 0
    for match in _UNITS.finditer(normalized):
        cost = _unit_cost(match.group())
        if used + cost > max_tokens:
            break
        used += cost
        end = match.end()
    return normalized[:end].strip()


def build_search_text(text: str, tokenizer_version: str = TOKENIZER_VERSION) -> str:
    """Emit unicode61-friendly terms, preserving technical terms and CJK recall."""
    if tokenizer_version != TOKENIZER_VERSION:
        raise ValueError("unsupported tokenizer version")
    normalized = unicodedata.normalize("NFKC", text).casefold()
    terms: list[str] = []
    for match in _SEARCH.finditer(normalized):
        term = match.group()
        if _IS_CJK.fullmatch(term[0]):
            terms.extend(term[i : i + 2] for i in range(len(term) - 1))
            terms.extend(term)
        else:
            terms.append(term)
            if any(c in term for c in "_.-:/"):
                terms.extend(part for part in re.split(r"[_.:/-]+", term) if part and part != term)
    return " ".join(terms)


def _pointer(path: str, key: str | int) -> str:
    return path + "/" + str(key).replace("~", "~0").replace("/", "~1")


def _digest(value: Any) -> str:
    return hashlib.sha256(
        json.dumps(
            value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), default=str
        ).encode()
    ).hexdigest()


def _identifier(*parts: Any) -> str:
    return "kb:" + _digest(parts)


@dataclass(frozen=True, slots=True)
class KBTreeNode:
    node_id: str
    parent_id: str | None
    level: int
    source_type: str
    source_id: str
    source_version: str
    source_key: str
    source_path: str
    study_id: str | None
    node_kind: str
    retention_class: RetentionClass
    title: str
    routing_summary: str
    body: str
    search_text: str
    source_ids: tuple[str, ...]
    anchor: str
    estimated_tokens: int
    metadata: dict[str, Any] = field(default_factory=dict, compare=True, hash=False)

    def __post_init__(self) -> None:
        if type(self.level) is not int or not 0 <= self.level <= 3:
            raise ValueError("node level must be between 0 and 3")
        if self.source_path and not self.source_path.startswith("/"):
            raise ValueError("source_path must be an RFC 6901 JSON Pointer")
        if self.retention_class not in {"metadata", "source_excerpt", "user_summary", "user_note"}:
            raise ValueError("invalid retention class")
        if self.estimated_tokens < 0:
            raise ValueError("estimated_tokens must be nonnegative")
        object.__setattr__(self, "source_ids", tuple(self.source_ids))
        object.__setattr__(self, "metadata", deepcopy(self.metadata))


@dataclass(frozen=True, slots=True)
class KBTree:
    root_id: str
    nodes: tuple[KBTreeNode, ...]
    metadata: dict[str, Any] = field(default_factory=dict)
    _by_id: Mapping[str, KBTreeNode] = field(init=False, repr=False, compare=False)
    _children: Mapping[str, tuple[KBTreeNode, ...]] = field(init=False, repr=False, compare=False)

    def __post_init__(self) -> None:
        nodes = tuple(self.nodes)
        by_id = {node.node_id: node for node in nodes}
        if len(by_id) != len(nodes) or self.root_id not in by_id:
            raise ValueError("tree IDs must be unique and include the root")
        children: dict[str, list[KBTreeNode]] = defaultdict(list)
        for node in nodes:
            if node.node_id == self.root_id:
                if node.level != 0 or node.parent_id is not None:
                    raise ValueError("invalid tree root")
            else:
                parent = by_id.get(node.parent_id)
                if parent is None or parent.level != node.level - 1:
                    raise ValueError("invalid tree parent or level")
                children[parent.node_id].append(node)
        object.__setattr__(self, "nodes", nodes)
        object.__setattr__(self, "metadata", deepcopy(self.metadata))
        object.__setattr__(self, "_by_id", MappingProxyType(by_id))
        object.__setattr__(
            self, "_children", MappingProxyType({k: tuple(v) for k, v in children.items()})
        )

    @property
    def by_id(self) -> Mapping[str, KBTreeNode]:
        return self._by_id

    @property
    def root(self) -> KBTreeNode:
        return self._by_id[self.root_id]

    def children(self, node_id: str) -> tuple[KBTreeNode, ...]:
        return self._children.get(node_id, ())

    def at_level(self, level: int) -> tuple[KBTreeNode, ...]:
        return tuple(node for node in self.nodes if node.level == level)


def _root(space_id: str, space_title: str, budget: int = 48) -> KBTreeNode:
    return KBTreeNode(
        _identifier("space", space_id),
        None,
        0,
        "space",
        space_id,
        "1",
        space_id,
        "",
        None,
        "knowledge_space",
        "metadata",
        space_title,
        build_routing_summary(space_title, budget),
        "",
        build_search_text(space_title),
        (),
        "",
        estimate_tokens(space_title),
        {},
    )


def _strings(value: Any) -> tuple[str, ...]:
    if isinstance(value, str):
        return (value,) if value else ()
    if isinstance(value, (list, tuple)):
        return tuple(v for v in value if isinstance(v, str) and v)
    return ()


def _direct_sources(value: Mapping[str, Any]) -> tuple[str, ...]:
    return tuple(
        dict.fromkeys(
            s
            for key in ("sourceIds", "source_ids", "sourceId", "source_id", "workId", "work_id")
            for s in _strings(value.get(key))
        )
    )


def _all_sources(value: Any) -> tuple[str, ...]:
    ids: dict[str, None] = {}

    def walk(item: Any) -> None:
        if isinstance(item, Mapping):
            ids.update(dict.fromkeys(_direct_sources(item)))
            for child in item.values():
                walk(child)
        elif isinstance(item, (list, tuple)):
            for child in item:
                walk(child)

    walk(value)
    return tuple(ids)


def _title(value: Any, fallback: str) -> str:
    if isinstance(value, Mapping):
        for key in ("zhTitle", "title_zh", "title", "headline", "label", "name", "problem"):
            if isinstance(value.get(key), str) and value[key].strip():
                return value[key].strip()
    return fallback


_IDENTITY_FIELDS = frozenset(
    {
        "id",
        "key",
        "slug",
        "sourceId",
        "sourceIds",
        "source_id",
        "source_ids",
        "workId",
        "work_id",
        "card_id",
        "source_type",
        "type",
        "kind",
        "role",
        "retention_class",
        "retentionClass",
        "title",
        "zhTitle",
        "title_zh",
        "headline",
        "name",
        "label",
        "original_title",
        "sourceReview",
        "review",
        "metadata",
        "diagram_nodes",
        "source_links",
        "url",
        "href",
        "figure",
        "colorToken",
        "hotspotId",
        "featuredSlugs",
        "targetSectionHint",
        "title_status",
        "body_source",
        "createdAt",
        "updatedAt",
        "created_at",
        "updated_at",
        "timestamp",
    }
)

_REPORT_METADATA_FIELDS = frozenset(
    {
        "chapterIntro",
        "needsReview",
        "provisionalLocation",
        "titlePending",
        "brief",
        "number",
        "repository",
        "status",
        "archiveVersion",
        "fingerprint",
        "version",
        "revision",
        "contentHash",
        "sha256",
        "schemaVersion",
        "schema_version",
        "targetSections",
    }
)


@dataclass(frozen=True, slots=True)
class _Atom:
    path: str
    text: str
    title: str
    source_ids: tuple[str, ...]
    metadata: dict[str, Any]


def _atoms(
    value: Any,
    path: str,
    title: str,
    inherited: tuple[str, ...] = (),
    metadata: Mapping[str, Any] | None = None,
    *,
    report: bool = False,
) -> Iterator[_Atom]:
    meta = dict(metadata or {})
    if isinstance(value, str):
        if value.strip() and not (report and re.fullmatch(r"[a-fA-F0-9]{64}", value.strip())):
            yield _Atom(path, value.strip(), title, inherited, meta)
    elif isinstance(value, (list, tuple)):
        # A rich-text run is one paragraph; keep link labels without inventing IDs.
        if value and all(
            isinstance(v, Mapping)
            and isinstance(v.get("text"), str)
            and set(v) <= {"text", "url", "href", "bold", "italic", "code", "type"}
            for v in value
        ):
            links = [v.get("url", v.get("href")) for v in value if v.get("url") or v.get("href")]
            text = "".join(v["text"] for v in value).strip()
            if text:
                yield _Atom(path, text, title, inherited, {**meta, "links": links})
        else:
            for i, child in enumerate(value):
                yield from _atoms(child, _pointer(path, i), title, inherited, meta, report=report)
    elif isinstance(value, Mapping):
        title = _title(value, title)
        sources = tuple(dict.fromkeys((*inherited, *_direct_sources(value))))
        for key in (
            "role",
            "status",
            "evidenceLevel",
            "repository",
            "number",
            "workId",
            "work_id",
            "sourceReview",
            "retention_class",
            "retentionClass",
            "anchor",
            "reportId",
            "sectionId",
        ):
            if key in value:
                meta[key] = deepcopy(value[key])
        scalar: list[tuple[str, str]] = []
        nested: list[tuple[str, Any]] = []
        for key, child in value.items():
            if (
                key in _IDENTITY_FIELDS
                or (report and key in _REPORT_METADATA_FIELDS)
                or child is None
            ):
                continue
            if report and key == "authors":
                authors = ", ".join(_strings(child))
                if authors:
                    scalar.append((key, authors))
            elif report and key == "triage" and isinstance(child, Mapping):
                triage = "; ".join(
                    f"{field}: {child[field]}"
                    for field in ("relevance", "reason")
                    if isinstance(child.get(field), str)
                    and child[field].strip()
                    or type(child.get(field)) in (int, float)
                )
                if triage:
                    scalar.append((key, triage))
            elif isinstance(child, (Mapping, list, tuple)):
                nested.append((key, child))
            elif isinstance(child, str) and child.strip():
                if not (report and re.fullmatch(r"[a-fA-F0-9]{64}", child.strip())):
                    scalar.append((key, child.strip()))
            elif type(child) in (int, float, bool) and not (report and isinstance(child, bool)):
                scalar.append((key, str(child)))
        if scalar:
            # Multiple related fields remain together, e.g. problem/optimization/limits.
            text = scalar[0][1] if len(scalar) == 1 else "\n".join(f"{k}: {v}" for k, v in scalar)
            atom_path = _pointer(path, scalar[0][0]) if len(scalar) == 1 else path
            yield _Atom(atom_path, text, title, sources, meta)
        for key, child in nested:
            if report and key == "blocks" and isinstance(child, list):
                intro_texts = {
                    " ".join(atom.text.split())
                    for atom in _atoms(
                        value.get("intro"), _pointer(path, "intro"), title, report=True
                    )
                }
                for i, block in enumerate(child):
                    for atom in _atoms(
                        block, _pointer(_pointer(path, key), i), title, sources, meta, report=True
                    ):
                        if (
                            isinstance(block, Mapping)
                            and block.get("chapterIntro") is True
                            and " ".join(atom.text.split()) in intro_texts
                        ):
                            continue
                        yield atom
            else:
                yield from _atoms(child, _pointer(path, key), title, sources, meta, report=report)
        if not scalar and not nested and title:
            title_key = next(
                (k for k in ("title", "zhTitle", "title_zh", "label", "name") if k in value), None
            )
            if title_key:
                yield _Atom(_pointer(path, title_key), str(value[title_key]), title, sources, meta)


def _report_item_atoms(
    value: Any, path: str, title: str, source_ids: tuple[str, ...]
) -> Iterator[_Atom]:
    """Render a collection item together; chunk offsets address this rendered body."""
    atoms = tuple(_atoms(value, path, title, source_ids, report=True))
    if not atoms:
        return
    text = "\n".join(atom.text for atom in atoms)
    if isinstance(value, Mapping) and title not in text:
        text = f"{title}\n{text}"
    metadata = dict(atoms[0].metadata)
    links = list(dict.fromkeys(link for atom in atoms for link in atom.metadata.get("links", ())))
    if links:
        metadata["links"] = links
    yield _Atom(path, text, title, source_ids, metadata)


def _chunks(text: str, budget: int) -> Iterator[tuple[str, int, int]]:
    """Split on lexical boundaries; split a pathological long identifier only as needed."""
    start = end = used = 0
    for match in _UNITS.finditer(text):
        token = match.group()
        cost = _unit_cost(token)
        if cost > budget:
            if end > start:
                yield text[start:end].strip(), start, end
            # One character always fits. ASCII words can safely use four per token.
            width = budget * 4 if re.fullmatch(r"[A-Za-z0-9_]+", token) else budget
            for offset in range(0, len(token), width):
                a, b = match.start() + offset, min(match.end(), match.start() + offset + width)
                yield text[a:b], a, b
            start = end = match.end()
            used = 0
        else:
            if used + cost > budget and end > start:
                yield text[start:end].strip(), start, end
                start, used = match.start(), 0
            used += cost
            end = match.end()
    if end > start and text[start:end].strip():
        yield text[start:end].strip(), start, end


class _Builder:
    def __init__(
        self,
        source_type: str,
        source_id: str,
        version: str,
        study_id: str | None,
        space_id: str,
        space_title: str,
        max_routing_tokens: int,
        max_leaf_tokens: int,
        source_key: str | None = None,
    ) -> None:
        if (
            type(max_routing_tokens) is not int
            or max_routing_tokens < 1
            or type(max_leaf_tokens) is not int
            or max_leaf_tokens < 1
        ):
            raise ValueError("token budgets must be positive integers")
        self.source_type, self.source_id, self.version = source_type, source_id, version
        self.source_key = source_key or f"{source_type}:{source_id}"
        self.study_id = study_id
        self.routing_budget, self.leaf_budget = max_routing_tokens, max_leaf_tokens
        self.nodes = [_root(space_id, space_title, max_routing_tokens)]

    def add(
        self,
        parent: KBTreeNode,
        level: int,
        path: str,
        kind: str,
        title: str,
        *,
        body: str = "",
        source_ids: tuple[str, ...] = (),
        anchor: str = "",
        retention: RetentionClass = "metadata",
        metadata: Mapping[str, Any] | None = None,
        discriminator: Any = "",
    ) -> KBTreeNode:
        node = KBTreeNode(
            _identifier(
                self.source_type,
                self.source_key,
                self.version,
                self.study_id,
                path,
                kind,
                discriminator,
            ),
            parent.node_id,
            level,
            self.source_type,
            self.source_id,
            self.version,
            self.source_key,
            path,
            self.study_id,
            kind,
            retention,
            title,
            build_routing_summary(body or title, self.routing_budget),
            body,
            build_search_text(f"{title}\n{body}"),
            source_ids,
            anchor or path,
            estimate_tokens(body or title),
            dict(metadata or {}),
        )
        self.nodes.append(node)
        return node

    def leaves(
        self,
        parent: KBTreeNode,
        atoms: Iterator[_Atom],
        kind: str = "paragraph",
        retention: RetentionClass = "source_excerpt",
        metadata: Mapping[str, Any] | None = None,
    ) -> None:
        for atom in atoms:
            chunks = tuple(_chunks(atom.text, self.leaf_budget))
            for i, (text, start, end) in enumerate(chunks):
                meta = {
                    **(metadata or {}),
                    **atom.metadata,
                    "chunk_index": i,
                    "chunk_count": len(chunks),
                    "char_start": start,
                    "char_end": end,
                }
                declared = meta.get("retention_class", meta.get("retentionClass"))
                leaf_retention = (
                    declared if declared in ("user_summary", "user_note") else retention
                )
                self.add(
                    parent,
                    3,
                    atom.path,
                    kind,
                    atom.title,
                    body=text,
                    source_ids=atom.source_ids,
                    anchor=f"{atom.path}#chunk={i}",
                    retention=leaf_retention,
                    metadata=meta,
                    discriminator=i,
                )

    def finish(self, metadata: Mapping[str, Any] | None = None) -> KBTree:
        # Use heading metadata for routing. Excerpt-derived summaries must not
        # become a side channel when a source changes to summary_only.
        children: dict[str, list[str]] = defaultdict(list)
        for node in self.nodes:
            if node.level == 2:
                children[node.parent_id].append(node.title)
        nodes = tuple(
            replace(
                node,
                routing_summary=build_routing_summary(
                    " · ".join([node.title, *children[node.node_id]]), self.routing_budget
                ),
            )
            if node.level == 1
            else node
            for node in self.nodes
        )
        return KBTree(
            nodes[0].node_id, nodes, {"tokenizer_version": TOKENIZER_VERSION, **(metadata or {})}
        )


def _version(data: Any, explicit: str | None = None) -> str:
    if explicit is not None:
        return str(explicit)
    if isinstance(data, Mapping):
        for key in ("version", "contentHash", "sha256", "source_version", "revision"):
            if data.get(key) is not None:
                return str(data[key])
    return _digest(data)


_REPORT_COLLECTIONS = (
    "sections",
    "chapters",
    "taxonomy",
    "gaps",
    "prProgress",
    "papers",
    "pullRequests",
    "references",
    "evidenceDetails",
    "hotspots",
    "insights",
    "featuredPrs",
    "baselineUpdates",
    "nextWatchlist",
    "allTrackedPrs",
    "pendingEvidence",
)
_REPORT_GROUP_TITLES = {
    "taxonomy": "Taxonomy",
    "gaps": "Research Gaps",
    "prProgress": "PR Progress",
    "papers": "Papers",
    "pullRequests": "Pull Requests",
    "references": "References",
    "evidenceDetails": "Evidence Details",
    "pendingEvidence": "Pending Evidence",
}
_REPORT_SINGLETONS = (
    "abstract",
    "researchQuestions",
    "intro",
    "summary",
    "tldr",
    "scopeSummary",
    "limitations",
    "methodology",
    "coverage_notice",
    "baselineR3SupplementNote",
)


def build_report_tree(
    report_data: Mapping[str, Any],
    *,
    report_id: str,
    report_version: str | None = None,
    study_id: str | None = None,
    space_id: str = "space:default",
    space_title: str = "Research Workspace",
    max_routing_tokens: int = 48,
    max_leaf_tokens: int = 600,
) -> KBTree:
    """Parse workbench, daily, chapter, and dynamic reports without schema coercion."""
    if not isinstance(report_data, Mapping) or not report_id:
        raise ValueError("a report mapping and report_id are required")
    builder = _Builder(
        "report",
        report_id,
        _version(report_data, report_version),
        study_id,
        space_id,
        space_title,
        max_routing_tokens,
        max_leaf_tokens,
    )
    title = _title(report_data, f"Report {report_id}")
    known: set[str] = set()
    for key in ("papers", "pullRequests", "references", "featuredPrs", "allTrackedPrs"):
        values = report_data.get(key, [])
        entries = (
            values.values()
            if isinstance(values, Mapping)
            else values
            if isinstance(values, list)
            else []
        )
        for value in entries:
            if isinstance(value, Mapping):
                known.update(_direct_sources(value))
                known.update(_strings(value.get("id")))
    # Daily/chapter reports declare work IDs directly on entry/card records.
    for key in ("sections", "chapters"):
        known.update(
            s for s in _all_sources(report_data.get(key)) if s.startswith(("github:", "paper:"))
        )
    unresolved = tuple(sorted(set(_all_sources(report_data)) - known))
    metadata = {
        key: deepcopy(report_data[key])
        for key in (
            "coverage",
            "candidateCoverage",
            "review",
            "reviewSummary",
            "sourceReview",
            "status",
            "pipelineStatus",
            "publicationStatus",
            "publication",
            "day",
            "asOf",
            "edition",
            "synthetic",
            "coverage_notice",
            "incorporatedEvidence",
        )
        if key in report_data
    }
    metadata["unresolved_source_ids"] = unresolved
    document = builder.add(builder.nodes[0], 1, "", "report", title, metadata=metadata)
    for key in (*_REPORT_SINGLETONS, *_REPORT_COLLECTIONS):
        value = report_data.get(key)
        if value is None or value == [] or value == {} or value == "":
            continue
        path = _pointer("", key)
        if key in _REPORT_COLLECTIONS:
            if isinstance(value, list):
                entries = [(_pointer(path, i), item) for i, item in enumerate(value)]
            elif isinstance(value, Mapping):
                # A single structured record versus a dictionary keyed by work ID.
                entries = (
                    [(path, value)]
                    if any(k in value for k in ("title", "id", "paragraphs", "problem"))
                    else [(_pointer(path, k), v) for k, v in value.items()]
                )
            else:
                entries = [(path, value)]
        else:
            entries = [(path, value)]
        grouped = key in _REPORT_GROUP_TITLES
        groups = (
            [(path, _REPORT_GROUP_TITLES[key], entries)]
            if grouped
            else [
                (item_path, _title(item, key), [(item_path, item)]) for item_path, item in entries
            ]
        )
        for branch_path, branch_title, items in groups:
            gap = key == "gaps"
            meta = {"report_field": key}
            if gap:
                meta["is_hypothesis"] = True
            item_sources = []
            for _, item in items:
                sources = _all_sources(item)
                if key in ("references", "papers", "pullRequests") and isinstance(item, Mapping):
                    sources = tuple(dict.fromkeys((*_strings(item.get("id")), *sources)))
                item_sources.append(sources)
            section = builder.add(
                document,
                2,
                branch_path,
                "gap" if gap else "section",
                branch_title,
                source_ids=tuple(dict.fromkeys(s for sources in item_sources for s in sources)),
                metadata=meta,
                anchor=branch_path
                if grouped or not isinstance(items[0][1], Mapping)
                else str(items[0][1].get("id", items[0][1].get("key", branch_path))),
            )
            for (item_path, item), sources in zip(items, item_sources, strict=True):
                item_meta = dict(meta)
                if gap:
                    item_meta["evidence_kind"] = (
                        "hypothesis"
                        if isinstance(item, Mapping) and item.get("status") == "hypothesis"
                        else "gap"
                    )
                item_title = _title(item, branch_title)
                builder.leaves(
                    section,
                    _report_item_atoms(item, item_path, item_title, sources)
                    if grouped
                    else _atoms(item, item_path, item_title, report=True),
                    kind="gap_item" if gap else "source_atom",
                    metadata=item_meta,
                )
    return builder.finish({"unresolved_source_ids": unresolved})


def build_session_tree(
    session_data: Mapping[str, Any],
    *,
    study_id: str | None = None,
    space_id: str = "space:default",
    space_title: str = "Research Workspace",
    max_routing_tokens: int = 48,
    max_leaf_tokens: int = 600,
) -> KBTree:
    """Build a thread with turn groups and message/memory atoms.

    Message bodies default to source_excerpt; memories default to user_summary.
    Only explicitly supplied user_summary/user_note classes override that default.
    """
    session_id = str(
        session_data.get(
            "session_id",
            session_data.get("id", session_data.get("thread_id", _digest(session_data))),
        )
    )
    study_id = (
        study_id
        if study_id is not None
        else session_data.get("study_id", session_data.get("studyId"))
    )
    builder = _Builder(
        "session",
        session_id,
        _version(session_data),
        study_id,
        space_id,
        space_title,
        max_routing_tokens,
        max_leaf_tokens,
    )
    thread = builder.add(
        builder.nodes[0],
        1,
        "",
        "thread",
        _title(session_data, "Conversation"),
        metadata={
            k: session_data[k] for k in ("created_at", "updated_at", "status") if k in session_data
        },
    )
    turns = session_data.get("turns")
    if isinstance(turns, list):
        groups = [(_pointer("/turns", i), turn) for i, turn in enumerate(turns)]
    else:
        groups = []
    if "messages" in session_data:
        groups.append(("/messages", {"messages": session_data["messages"]}))
    if "memories" in session_data:
        groups.append(("/memories", {"memories": session_data["memories"]}))
    for i, (path, turn) in enumerate(groups):
        title = _title(turn, f"Turn {i + 1}")
        group = builder.add(thread, 2, path, "turn_group", title)
        if isinstance(turn, Mapping) and ("messages" in turn or "memories" in turn):
            for key in ("messages", "memories"):
                if key in turn:
                    atom_path = path if path == f"/{key}" else _pointer(path, key)
                    builder.leaves(
                        group,
                        _atoms(turn[key], atom_path, title),
                        "memory_atom" if key == "memories" else "message_atom",
                        "user_summary" if key == "memories" else "source_excerpt",
                    )
        else:
            builder.leaves(group, _atoms(turn, path, title), "message_atom")
    return builder.finish()


def build_notes_tree(
    notes: Sequence[Mapping[str, Any]],
    *,
    study_id: str | None = None,
    space_id: str = "space:default",
    space_title: str = "Research Workspace",
    collection_id: str = "default",
    collection_title: str = "Notes",
    max_routing_tokens: int = 48,
    max_leaf_tokens: int = 600,
) -> KBTree:
    """Keep user commentary and report excerpts distinct, with target anchors."""
    # sqlite3.Row exposes keys but not get(); normalize before snapshot hashing too.
    notes = tuple(dict(note) for note in notes)
    builder = _Builder(
        "notes",
        collection_id,
        _version(notes),
        study_id,
        space_id,
        space_title,
        max_routing_tokens,
        max_leaf_tokens,
    )
    collection = builder.add(builder.nodes[0], 1, "", "note_collection", collection_title)
    for i, note in enumerate(notes):
        path = _pointer("", i)
        title = _title(note, str(note.get("topic", "Note")))
        target = note.get("target", {})
        if isinstance(target, str):
            try:
                target = json.loads(target)
            except ValueError:
                target = {}
        target = target if isinstance(target, Mapping) else {}
        metadata = {
            "target_report_id": note.get(
                "report_id", note.get("reportId", target.get("report_id", target.get("reportId")))
            ),
            "target_section_id": note.get(
                "section_id",
                note.get("sectionId", target.get("section_id", target.get("sectionId"))),
            ),
            "target_anchor": note.get("anchor", target.get("anchor")),
            "note_id": note.get("note_id", note.get("id", str(i))),
            "external_note_id": note.get("external_note_id", note.get("externalNoteId")),
            "source_app": note.get("source_app", note.get("sourceApp")),
            "study_id": note.get("study_id", note.get("studyId", study_id)),
            "project_id": note.get("project_id", note.get("projectId")),
        }
        topic = builder.add(
            collection,
            2,
            path,
            "note_topic",
            title,
            metadata=metadata,
            anchor=str(metadata["target_anchor"] or path),
        )
        target_report_id = metadata["target_report_id"]
        report_linked = isinstance(target_report_id, str) and bool(target_report_id)
        # Explicit text fields avoid indexing ownership, permissions, or routing data.
        for key in (
            "text",
            "body",
            "content",
            "note",
            "summary",
            "highlight",
            "quote",
            "comment",
            "highlight_text",
            "highlightText",
            "note_markdown",
            "noteMarkdown",
        ):
            if key in note:
                retention: RetentionClass = (
                    "source_excerpt"
                    if report_linked
                    and key in {"highlight", "quote", "highlight_text", "highlightText"}
                    else "user_note"
                )
                # Field ownership determines retention, including nested rich text.
                atoms = (
                    replace(atom, metadata={**atom.metadata, "retention_class": retention})
                    for atom in _atoms(note[key], _pointer(path, key), title, _direct_sources(note))
                )
                builder.leaves(
                    topic,
                    atoms,
                    "highlight_note",
                    retention,
                    metadata,
                )
    return builder.finish()


def merge_trees(trees: Sequence[KBTree], *, space_id: str, space_title: str) -> KBTree:
    """Deduplicate identical snapshots; reject conflicting IDs rather than lose data."""
    root = _root(space_id, space_title)
    merged = {root.node_id: root}
    unresolved: set[str] = set()
    for tree in trees:
        unresolved.update(tree.metadata.get("unresolved_source_ids", ()))
        for node in tree.nodes:
            if node.level == 0:
                continue
            if node.level == 1:
                node = replace(node, parent_id=root.node_id)
            previous = merged.get(node.node_id)
            if previous is not None and previous != node:
                raise ValueError("conflicting tree snapshots share a node ID")
            merged[node.node_id] = node
    return KBTree(
        root.node_id,
        tuple(merged.values()),
        {
            "tokenizer_version": TOKENIZER_VERSION,
            "unresolved_source_ids": tuple(sorted(unresolved)),
        },
    )
