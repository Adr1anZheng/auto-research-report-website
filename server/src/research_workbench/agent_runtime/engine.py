"""Owner-only agent orchestration, read-only skills, and source reauthorization.

Injected answer generators are trusted server adapters, called as
``generator(context=SkillContext, query=str, evidence=SkillOutput)``. They return
text or {text, citations, memory_proposals}; async iterables of those values are
also supported. Paid adapters must use context.runtime.metered_client (or the
ledger call lifecycle), never perform unmetered provider I/O.
"""

from __future__ import annotations

import asyncio
import hashlib
import inspect
import ipaddress
import json
import math
import re
import secrets
from dataclasses import asdict, dataclass, field
from time import time
from urllib.parse import unquote, urlsplit
from uuid import uuid4

from ..agent_storage.cold_retention import load_cold_session
from ..retrieval.decision_rag import (
    CircuitBreaker,
    ConversationalNotepad,
    DecisionRAGEngine,
    LocalFTS5Index,
    NotepadPage,
    SourceAccessPolicy,
)
from ..retrieval.systemone_client import (
    ALLOWED_SYSTEMONE_ENDPOINTS,
    SystemOneError,
    validate_model,
)
from ..retrieval.tree_builder import (
    KBTree,
    KBTreeNode,
    build_search_text,
    build_session_tree,
    estimate_tokens,
)
from .ledger import AgentLedgerManager, integer
from .sse import (
    CONTENT_EVENTS,
    TERMINAL_STATES,
    AgentRuntimeError,
    EventJournal,
    StreamCoordinator,
    TurnRuntimeState,
    fail,
    json_line,
    safe_error_payload,
    split_message_delta_chunks,
)

DEFAULT_SETTINGS = dict(
    use_reports=True, use_notes=True, use_global_memory=False, use_public_daily=True
)
_FORBIDDEN_ARGUMENTS = frozenset(
    {
        "owner",
        "owner_user_id",
        "userId",
        "role",
        "authz_version",
        "scope",
        "privilege",
        "auto_confirm",
        "autoConfirm",
        "confirmed",
        "confirmation",
        "bypass",
        "system_prompt",
        "project_settings",
        "projectSettings",
        "study_id",
        "ownerUserId",
    }
)


class SkillNotAllowedError(AgentRuntimeError):
    def __init__(self):
        super().__init__(403, "forbidden")


@dataclass(frozen=True)
class SkillSpec:
    name: str
    handler: object
    allowed_arg_keys: frozenset[str] = frozenset()


@dataclass
class SkillOutput:
    data: dict = field(default_factory=dict)
    source_refs: tuple[str, ...] = ()
    citations: tuple[dict, ...] = ()
    source_archived: bool = False


@dataclass
class SkillContext:
    runtime: SkillRuntime
    state: TurnRuntimeState
    call_id: str = ""

    @property
    def owner_user_id(self):
        return self.state.owner_user_id

    @property
    def session_id(self):
        return self.state.session_id

    @property
    def turn_id(self):
        return self.state.turn_id

    @property
    def cancel_event(self):
        return self.state.cancel_event

    @property
    def thread_cancel_event(self):
        return self.state.thread_cancel_event

    async def checkpoint(self):
        await self.runtime.service.wait_connected(self.state)
        self.runtime.service.authorize_state(self.state, write=True)


class SkillRegistry:
    """Registration is a server operation. Request text never extends this allowlist."""

    def __init__(self, specs=()):
        self._specs = {}
        for spec in specs:
            self.register(spec)

    def register(self, spec):
        if (
            not isinstance(spec, SkillSpec)
            or not re.fullmatch(r"[a-z][a-z0-9_]{0,63}", spec.name)
            or spec.name in self._specs
            or not callable(spec.handler)
            or set(spec.allowed_arg_keys) & _FORBIDDEN_ARGUMENTS
        ):
            raise SkillNotAllowedError()
        self._specs[spec.name] = spec

    def resolve(self, name, arguments):
        if not isinstance(name, str) or name not in self._specs or type(arguments) is not dict:
            raise SkillNotAllowedError()
        spec = self._specs[name]
        if set(arguments) - set(spec.allowed_arg_keys) or set(arguments) & _FORBIDDEN_ARGUMENTS:
            raise SkillNotAllowedError()

        # Nested objects cannot smuggle privilege overrides either.
        def check(value):
            if isinstance(value, dict):
                if set(value) & _FORBIDDEN_ARGUMENTS:
                    raise SkillNotAllowedError()
                for item in value.values():
                    check(item)
            elif isinstance(value, list):
                for item in value:
                    check(item)

        check(arguments)
        json_line(arguments)
        return spec

    @property
    def names(self):
        return frozenset(self._specs)


def public_url(value):
    if not isinstance(value, str) or len(value) > 4096:
        raise fail("invalid_request")
    decoded = unquote(value)
    if any(ord(c) < 33 or ord(c) == 127 for c in decoded) or "\\" in decoded:
        raise fail("invalid_request")
    try:
        url = urlsplit(value)
        host = (url.hostname or "").rstrip(".").lower()
        if (
            url.scheme not in {"http", "https"}
            or not host
            or url.username is not None
            or url.password is not None
        ):
            raise ValueError
        if url.port is not None and not 1 <= url.port <= 65535:
            raise ValueError
        try:
            address = ipaddress.ip_address(host)
        except ValueError:
            if (
                host in {"localhost", "localhost.localdomain"}
                or "." not in host
                or host.endswith((".localhost", ".local", ".internal", ".home", ".lan"))
                or not re.fullmatch(r"[a-z0-9.-]+", host)
                or all(part.isdigit() or part.startswith("0x") for part in host.split("."))
            ):
                raise ValueError from None
        else:
            if not address.is_global:
                raise ValueError
    except (ValueError, TypeError):
        raise fail("invalid_request") from None
    return value


class MeteredSystemOneClient:
    """No retry after send intent; every provider invocation has one ledger identity."""

    def __init__(self, context, client):
        self.context, self.client = context, client
        self.model = client.model

    async def noul(self, *args, **kwargs):
        return await self._call("noul", *args, **kwargs)

    async def choice(self, *args, **kwargs):
        return await self._call("choice", *args, **kwargs)

    async def _call(self, method, *args, **kwargs):
        context, service = self.context, self.context.runtime.service
        state = context.state
        await context.checkpoint()
        spec = validate_model(self.client.model)
        if kwargs.get("model", self.model) != self.model:
            raise SystemOneError("zdr_policy_violation")
        config = getattr(self.client, "config", None)
        if config is not None and (
            not config.strict_zdr
            or config.allow_non_zdr_models
            or config.endpoint not in ALLOWED_SYSTEMONE_ENDPOINTS
        ):
            raise SystemOneError("zdr_policy_violation")
        service.verify_sources(state, state.source_ids)
        # Reserve an upper bound before each request. SystemOne decisions have
        # bounded input and no generated output tokens in the frozen model.
        async with state.lock:
            service.check_side_effects(state)
            turn = service.ledger.turn(state.turn_id)
            with service.control_store.connection() as db:
                unresolved = {
                    row[0]
                    for row in db.execute(
                        "SELECT call_id FROM wb_agent_calls WHERE turn_id=? AND state IN ('prepared','sent_unknown')",
                        (state.turn_id,),
                    )
                }
            if unresolved - state.inflight_calls:
                raise SystemOneError("usage_unreconciled")
            state.call_index += 1
            token_bound = spec.input_limit
            cost_bound = spec.estimate_cost_nusd(token_bound)
            # Extend for every call; the initial turn reservation remains an
            # additional safety margin and is released at definitive settlement.
            service.ledger.extend_turn_reservation(
                state.turn_id, additional_tokens=token_bound, additional_cost_nusd=cost_bound
            )
            call = service.ledger.prepare_call(
                state.turn_id,
                state.call_index,
                model_id=spec.model_id,
                canonical_id=spec.canonical_id,
                price_version=turn["price_version"],
            )
            if not call["created"]:
                raise SystemOneError("usage_unreconciled")
            try:
                service.check_side_effects(state)
                validate_model(self.client.model)
                service.verify_sources(state, state.source_ids)
            except BaseException:
                service.ledger.mark_call_not_started(call["call_id"])
                raise
            service.ledger.mark_call_sent_unknown(call["call_id"])
            state.inflight_calls.add(call["call_id"])
        received = False
        try:
            result = await getattr(self.client, method)(
                *args, **kwargs, cancel_event=state.cancel_event
            )
            received = True
            usage = result.usage
            input_tokens, output_tokens = integer(usage.input_tokens), integer(usage.output_tokens)
            cost = integer(usage.estimated_cost_nusd)
            # The published integer list price is authoritative, never allowance.
            if cost != spec.estimate_cost_nusd(input_tokens, output_tokens):
                raise SystemOneError("invalid_usage")
            completed = service.ledger.complete_call(
                call["call_id"],
                input_tokens=input_tokens,
                output_tokens=output_tokens,
                cached_tokens=integer(getattr(usage, "cached_tokens", 0)),
                cost_nusd=cost,
            )
        except asyncio.CancelledError:
            raise
        except SystemOneError as exc:
            if not received and exc.delivery_state == "not_sent":
                service.ledger.mark_call_provably_unsent(call["call_id"])
            raise
        except Exception:
            raise SystemOneError("provider_unavailable") from None
        finally:
            state.inflight_calls.discard(call["call_id"])
        # Usage may finish during the grace period. Record accounting immediately,
        # but do not start another side effect or emit content until reconnected.
        if state.terminal:
            service.finalize_completed_turn(state.owner_user_id, state.turn_id)
        else:
            await service.emit(
                state,
                "usage.recorded",
                dict(
                    usageId=completed["usage_identity"],
                    inputTokens=input_tokens,
                    outputTokens=output_tokens,
                    cachedTokens=completed["cached_tokens"],
                    tokens=input_tokens + output_tokens,
                    costNusd=cost,
                    currency="USD",
                    priceVersion=completed["price_version"],
                    state="settled",
                ),
            )
        return result


class SkillRuntime:
    def __init__(self, service, registry=None):
        self.service = service
        self.registry = registry or SkillRegistry(
            [
                SkillSpec("kb_decision_search", self.kb_decision_search, frozenset({"query"})),
                SkillSpec(
                    "report_section_reader",
                    self.report_section_reader,
                    frozenset({"resourceId", "sectionId"}),
                ),
                SkillSpec("note_lookup", self.note_lookup, frozenset({"query", "noteId"})),
                SkillSpec("public_daily_search", self.public_daily_search, frozenset({"query"})),
                SkillSpec(
                    "research_query_draft",
                    self.research_query_draft,
                    frozenset({"studyId", "projectId", "query", "days"}),
                ),
            ]
        )

    def metered_client(self, context):
        client = self.service.systemone_client
        return MeteredSystemOneClient(context, client) if client is not None else None

    async def call(self, state, name, arguments):
        spec = self.registry.resolve(name, arguments)
        await self.service.wait_connected(state)
        self.service.check_side_effects(state)
        context = SkillContext(self, state, str(uuid4()))
        owner = state.owner_user_id
        with self.service.kb_store.transaction(owner) as db:
            self.service.check_side_effects(state)
            db.execute(
                "INSERT INTO agent_tool_calls(call_id,turn_id,tool_name,input_json,created_at) VALUES(?,?,?,?,?)",
                (context.call_id, state.turn_id, name, json_line(arguments), self.service.clock()),
            )
        status = "pending_confirmation" if name == "research_query_draft" else "started"
        await self.service.emit(
            state, "tool.called", dict(callId=context.call_id, tool=name, status=status)
        )
        try:
            output = spec.handler(context, **arguments)
            if inspect.isawaitable(output):
                output = await output
            if not isinstance(output, SkillOutput):
                raise fail("tool_failed")
        except AgentRuntimeError:
            raise
        except asyncio.CancelledError:
            raise
        except Exception:
            raise fail("tool_failed") from None
        await context.checkpoint()
        self.service.verify_sources(state, output.source_refs, excerpt=not output.source_archived)
        with self.service.kb_store.transaction(owner) as db:
            self.service.check_side_effects(state)
            self.service.kb_store._refs(
                db,
                output.source_refs,
                "tool",
                context.call_id,
                self.service.clock(),
                excerpt=not output.source_archived,
            )
            # Draft handler has already persisted its single-use confirmation hash.
            if name != "research_query_draft":
                db.execute(
                    "UPDATE agent_tool_calls SET output_json=?,source_refs_json=? WHERE call_id=?",
                    (json_line(output.data), json_line(output.source_refs), context.call_id),
                )
        state.source_ids.update(output.source_refs)
        await self.service.emit(
            state,
            "tool.result",
            dict(
                callId=context.call_id,
                status="pending_confirmation" if name == "research_query_draft" else "completed",
                result=output.data,
                sourceArchived=output.source_archived,
            ),
            source_ids=output.source_refs,
            excerpt=not output.source_archived,
        )
        return output

    def settings(self, context):
        session = self.service.session(context.owner_user_id, context.session_id)
        study = session["study_id"]
        if study:
            return self.service.project_settings(context.owner_user_id, study)
        return DEFAULT_SETTINGS.copy()

    def _allowed_source(self, db, context, source, settings, *, for_note=False):
        kind = source["source_type"]
        if (
            kind == "report"
            and not settings["use_reports"]
            and not for_note
            or kind in {"note", "notes"}
            and not settings["use_notes"]
            or kind == "memory"
            and not settings["use_global_memory"]
            or kind == "public_daily"
            and not settings["use_public_daily"]
        ):
            return False
        session = self.service.session(context.owner_user_id, context.session_id)
        if source["study_id"] not in {None, session["study_id"]}:
            return False
        # Traverse lineage as well: a session index cannot reintroduce a report
        # when use_reports is disabled, or an unconsented global memory.
        ancestors = db.execute(
            "WITH RECURSIVE refs(id) AS (SELECT ? UNION SELECT r.source_id FROM agent_source_refs r JOIN refs ON r.target_id=refs.id WHERE r.target_type='source') SELECT s.* FROM kb_sources s JOIN refs ON refs.id=s.source_key",
            (source["source_key"],),
        ).fetchall()
        for ancestor in ancestors:
            kind = ancestor["source_type"]
            if (
                ancestor["study_id"] not in {None, session["study_id"]}
                or kind == "public_daily"
                and not settings["use_public_daily"]
                or kind == "report"
                and not settings["use_reports"]
                and not for_note
                or kind in {"note", "notes"}
                and not settings["use_notes"]
                or kind == "memory"
                and not settings["use_global_memory"]
            ):
                return False
        return True

    def _note_source(self, context, note_id, source_id):
        """Keep note identity in lineage; its parent report alone cannot revoke it."""
        kb, owner = self.service.kb_store, context.owner_user_id
        with kb.transaction(owner) as db:
            note = db.execute(
                "SELECT * FROM highlight_notes WHERE note_id=? AND deleted_at IS NULL", (note_id,)
            ).fetchone()
            if note is None:
                raise fail("stream_resume_unavailable")
            source = db.execute(
                "SELECT study_id FROM kb_sources WHERE source_key=?", (source_id,)
            ).fetchone()
            key = f"note:{note_id}"
            kb.upsert_kb_source(
                owner,
                note_id,
                source_key=key,
                source_type="note",
                source_version=note["version"],
                study_id=source[0],
                source_refs=(source_id,),
                now=self.service.clock(),
            )
        return key

    def _tree(self, context):
        owner, kb = context.owner_user_id, self.service.kb_store
        settings = self.settings(context)
        root = KBTreeNode(
            "root",
            None,
            0,
            "space",
            owner,
            "1",
            "root",
            "",
            None,
            "space",
            "metadata",
            "",
            "",
            "",
            "",
            (),
            "",
            0,
        )
        nodes, lifecycle, cutoffs, authorized = [root], {}, {}, set()
        with kb.connection(owner) as db:
            sources = db.execute("SELECT * FROM kb_sources ORDER BY source_key").fetchall()
            for source in sources:
                key = source["source_key"]
                ordinary_allowed = self._allowed_source(db, context, source, settings)
                notes_allowed = settings["use_notes"] and self._allowed_source(
                    db, context, source, settings, for_note=True
                )
                if not ordinary_allowed and not notes_allowed:
                    continue
                try:
                    self.service.journal.verify_sources(owner, (key,), db=db)
                except AgentRuntimeError:
                    continue
                rows = db.execute(
                    "SELECT * FROM kb_nodes WHERE source_id=? ORDER BY id", (key,)
                ).fetchall()
                eligible = []
                for row in rows:
                    if not (notes_allowed if row["note_id"] else ordinary_allowed):
                        continue
                    if row["memory_id"] and not settings["use_global_memory"]:
                        continue
                    if row["note_id"] and not settings["use_notes"]:
                        continue
                    refs = tuple(
                        r[0]
                        for r in db.execute(
                            "SELECT source_id FROM agent_source_refs WHERE target_type='node' AND target_id=?",
                            (row["node_id"],),
                        )
                    )
                    try:
                        if row["note_id"]:
                            refs += (self._note_source(context, row["note_id"], key),)
                        self.service.journal.verify_sources(owner, refs, db=db)
                    except AgentRuntimeError:
                        continue
                    if row["body"]:
                        eligible.append((row, refs))
                if not eligible:
                    continue
                authorized.add(key)
                lifecycle[key] = "online"
                if source["readable_until"] is not None:
                    cutoffs[key] = source["readable_until"]

                def node(identity, parent, level, body, title="", refs=()):
                    return KBTreeNode(
                        identity,
                        parent,
                        level,
                        source["source_type"],
                        source["source_id"],
                        source["source_version"],
                        key,
                        "",
                        source["study_id"],
                        "chunk",
                        "source_excerpt",
                        title,
                        title,
                        body,
                        build_search_text(title + " " + body),
                        tuple({key, *refs}),
                        "",
                        estimate_tokens(body),
                    )

                route, page = f"route:{key}", f"page:{key}"
                nodes.extend(
                    [
                        node(route, "root", 1, "", source["title"]),
                        node(page, route, 2, "", source["title"]),
                    ]
                )
                nodes.extend(
                    node(row["node_id"], page, 3, row["body"], row["title"], refs)
                    for row, refs in eligible
                )
        tree = KBTree("root", tuple(nodes))
        return tree, SourceAccessPolicy(
            lifecycle=lifecycle,
            readable_until=cutoffs,
            authorized_source_keys=frozenset(authorized),
            clock=self.service.clock,
        )

    async def kb_decision_search(self, context, query):
        if not isinstance(query, str) or not query.strip():
            raise fail("invalid_request")
        await context.checkpoint()
        tree, policy = self._tree(context)
        state = context.state
        notepad = ConversationalNotepad(clock=self.service.clock)
        session = self.service.session(context.owner_user_id, context.session_id)
        try:
            pages = json.loads(session["notepad_json"]).get("pages", [])
            notepad._pages = [NotepadPage(**page) for page in pages[: notepad.max_size]]
        except (ValueError, TypeError, KeyError):
            notepad._pages = []
        notepad.reauthorize(tree, policy)
        # Any content sent to the decision provider carries full source lineage.
        refs = {ref for node in tree.nodes if node.level for ref in node.source_ids}
        self.service.verify_sources(state, refs)
        state.source_ids.update(refs)
        with LocalFTS5Index() as index:
            index.index_tree(tree)
            engine = DecisionRAGEngine(
                tree,
                self.metered_client(context),
                index=index,
                policy=policy,
                notepad=notepad,
                circuit_breaker=self.service.circuit_breaker,
            )
            async with engine:
                result = await engine.retrieve(query, cancel_event=context.cancel_event)
        await context.checkpoint()
        self.service.verify_sources(state, refs)
        notepad.reauthorize(tree, policy)
        self.service.kb_store.update_session_notepad(
            context.owner_user_id,
            context.session_id,
            {"pages": [asdict(page) for page in notepad.pages]},
            source_ids=tuple(page.source_key for page in notepad.pages),
            now=self.service.clock(),
        )
        hits = [
            dict(resourceId=hit.node_id, text=hit.node.body, sourceId=hit.source_key)
            for hit in result.hits
        ]
        hit_refs = tuple(sorted({ref for hit in result.hits for ref in hit.node.source_ids}))
        citations = tuple(dict(resourceId=hit.node_id) for hit in result.hits)
        return SkillOutput(dict(mode=result.mode, hits=hits), hit_refs, citations)

    async def report_section_reader(self, context, resourceId, sectionId=None):
        if not self.settings(context)["use_reports"]:
            raise SkillNotAllowedError()
        kb, owner = self.service.kb_store, context.owner_user_id
        with kb.connection(owner) as db:
            source = db.execute(
                "SELECT * FROM kb_sources WHERE source_type='report' AND (source_key=? OR source_id=?)",
                (resourceId, resourceId),
            ).fetchone()
            if source is None:
                raise fail("not_found")
            try:
                _, archived = kb._source(db, source["source_key"], self.service.clock())
            except ValueError:
                raise fail("not_found") from None
            if not self._allowed_source(db, context, source, self.settings(context)):
                raise fail("not_found")
            self.service.journal.verify_sources(
                owner, (source["source_key"],), excerpt=False, db=db
            )
            if self.service.control_store is not None:
                with self.service.control_store.connection() as control:
                    report = control.execute(
                        "SELECT * FROM wb_research_reports WHERE report_id=? AND owner_user_id=?",
                        (source["source_id"], owner),
                    ).fetchone()
                    tombstone = control.execute(
                        "SELECT 1 FROM wb_research_tombstones WHERE object_id IN (?,?)",
                        (source["source_id"], source["study_id"]),
                    ).fetchone()
                if tombstone or (report is not None and report["delete_requested_at"] is not None):
                    raise fail("not_found")
                if report is not None:
                    cutoff = report["user_readable_until"]
                    archived |= (
                        report["archive_state"] != "online"
                        or type(cutoff) not in (int, float)
                        or not math.isfinite(cutoff)
                        or cutoff <= self.service.clock()
                    )
            rows = db.execute(
                "SELECT * FROM kb_nodes WHERE source_id=? AND (? IS NULL OR node_id=?) ORDER BY id LIMIT 50",
                (source["source_key"], sectionId, sectionId),
            ).fetchall()
            sections = [
                dict(
                    resourceId=r["node_id"],
                    text=r["body"] if r["retention_class"] != "metadata" else "",
                    retentionClass=r["retention_class"],
                )
                for r in rows
                if not archived or r["retention_class"] in {"user_summary", "metadata"}
            ]
        return SkillOutput(
            dict(sections=sections, sourceArchived=archived),
            (source["source_key"],),
            source_archived=archived,
        )

    async def note_lookup(self, context, query="", noteId=None):
        if not self.settings(context)["use_notes"] or not isinstance(query, str):
            raise SkillNotAllowedError()
        kb, owner = self.service.kb_store, context.owner_user_id
        notes, refs, archived_any = [], set(), False
        with kb.connection(owner) as db:
            rows = db.execute(
                "SELECT * FROM highlight_notes WHERE deleted_at IS NULL AND (? IS NULL OR note_id=?) ORDER BY updated_at DESC LIMIT 50",
                (noteId, noteId),
            ).fetchall()
            for row in rows:
                source = db.execute(
                    "SELECT * FROM kb_sources WHERE source_key=?", (row["source_id"],)
                ).fetchone()
                if source is None or not self._allowed_source(
                    db, context, source, self.settings(context), for_note=True
                ):
                    continue
                try:
                    _, archived = kb._source(db, row["source_id"], self.service.clock())
                    note_refs = {row["source_id"]}
                    if row["report_id"]:
                        parent = db.execute(
                            "SELECT source_key FROM kb_sources WHERE source_type='report' AND source_id=?",
                            (row["report_id"],),
                        ).fetchone()
                        if parent is None:
                            continue
                        _, parent_archived = kb._source(db, parent[0], self.service.clock())
                        archived |= parent_archived
                        note_refs.add(parent[0])
                    self.service.journal.verify_sources(owner, note_refs, excerpt=False, db=db)
                    try:
                        self.service.journal.verify_sources(owner, note_refs, db=db)
                    except AgentRuntimeError:
                        archived = True
                except (ValueError, AgentRuntimeError):
                    continue
                text = row["note_markdown"] + ("" if archived else row["highlight_text"])
                if query.casefold() not in text.casefold():
                    continue
                notes.append(
                    dict(
                        noteId=row["note_id"],
                        note_markdown=row["note_markdown"],
                        highlight_text="" if archived else row["highlight_text"],
                        sourceArchived=archived,
                    )
                )
                refs.update(note_refs)
                refs.add(self._note_source(context, row["note_id"], row["source_id"]))
                archived_any |= archived
        if archived_any:
            # One retained-content envelope never mixes raw excerpts from another
            # report; otherwise a later expiry could bypass replay's cutoff check.
            for note in notes:
                note["highlight_text"] = ""
        return SkillOutput(dict(notes=notes), tuple(sorted(refs)), source_archived=archived_any)

    async def public_daily_search(self, context, query):
        if not self.settings(context)["use_public_daily"] or not isinstance(query, str):
            raise SkillNotAllowedError()
        provider = self.service.public_daily_provider
        refs = set()
        if provider is not None:
            rows = provider(query)
            if inspect.isawaitable(rows):
                rows = await rows
        else:
            with self.service.kb_store.connection(context.owner_user_id) as db:
                rows = []
                for row in db.execute(
                    "SELECT n.body,s.* FROM kb_nodes n JOIN kb_sources s ON n.source_id=s.source_key WHERE s.source_type='public_daily' AND s.state='ready' AND n.body LIKE ? LIMIT 20",
                    ("%" + query + "%",),
                ):
                    if not self._allowed_source(db, context, row, self.settings(context)):
                        continue
                    try:
                        self.service.journal.verify_sources(
                            context.owner_user_id, (row["source_key"],), db=db
                        )
                    except AgentRuntimeError:
                        continue
                    refs.add(row["source_key"])
                    rows.append(dict(text=row["body"], url=row["title"]))
        results = [
            dict(text=str(row.get("text", ""))[:2000], url=public_url(row["url"]))
            for row in rows[:20]
        ]
        return SkillOutput(
            dict(results=results),
            tuple(sorted(refs)),
            citations=tuple(dict(url=row["url"]) for row in results),
        )

    async def research_query_draft(self, context, query, days, studyId=None, projectId=None):
        if studyId is not None and projectId is not None and studyId != projectId:
            raise fail("invalid_request")
        study = studyId or projectId
        self.service.project_settings(context.owner_user_id, study)
        if (
            not isinstance(query, str)
            or not 2 <= len(query.strip()) <= 120
            or type(days) is not int
            or days not in {7, 30, 90, 180, 365}
        ):
            raise fail("invalid_request")
        draft = dict(studyId=study, query=query.strip(), days=days)
        token = secrets.token_urlsafe(32)
        result = dict(
            draft=draft,
            argumentsDigest=hashlib.sha256(json_line(draft).encode()).hexdigest(),
            confirmationHash=hashlib.sha256(token.encode()).hexdigest(),
            confirmationExpiresAt=self.service.clock() + 300,
            confirmationUsed=False,
        )
        with self.service.kb_store.transaction(context.owner_user_id) as db:
            db.execute(
                "UPDATE agent_tool_calls SET output_json=? WHERE call_id=?",
                (json_line(result), context.call_id),
            )
        # Confirmation is handed to the owner UI; no Track 1 enqueue is reachable.
        return SkillOutput(
            dict(
                draft=draft,
                argumentsDigest=result["argumentsDigest"],
                confirmationToken=token,
                confirmationExpiresAt=result["confirmationExpiresAt"],
            )
        )


class AgentRuntimeService:
    max_terminal_states = 128

    def __init__(
        self,
        *,
        control_store,
        kb_store,
        research_store=None,
        systemone_client=None,
        answer_generator=None,
        skill_registry=None,
        auth_config=None,
        clock=time,
        heartbeat_seconds=15.0,
        disconnect_grace_seconds=15.0,
    ):
        self.control_store, self.kb_store, self.research_store = (
            control_store,
            kb_store,
            research_store,
        )
        self.systemone_client, self.answer_generator, self.auth_config = (
            systemone_client,
            answer_generator,
            auth_config,
        )
        self.clock, self.states = clock, {}
        self.public_daily_provider = None
        self.circuit_breaker = CircuitBreaker(clock=clock)
        self.ledger = AgentLedgerManager(control_store, kb_store, clock=clock)
        self.journal = EventJournal(kb_store, clock=clock, control_store=control_store)
        self.streams = StreamCoordinator(
            self,
            heartbeat_seconds=heartbeat_seconds,
            disconnect_grace_seconds=disconnect_grace_seconds,
        )
        self.skills = SkillRuntime(self, skill_registry)
        self._closed = False

    def session(self, owner, session_id):
        with self.kb_store.connection(owner) as db:
            row = db.execute(
                "SELECT * FROM agent_sessions WHERE session_id=? AND deleted_at IS NULL",
                (session_id,),
            ).fetchone()
        if row is None:
            raise fail("not_found")
        return dict(row)

    def project_settings(self, owner, study_id):
        with self.control_store.connection() as db:
            if not db.execute(
                "SELECT 1 FROM wb_research_studies WHERE id=? AND owner_user_id=?",
                (study_id, owner),
            ).fetchone():
                raise fail("not_found")
        settings = self.control_store.get_project_settings(owner, study_id)
        return {
            key: bool(settings[key]) if settings else value
            for key, value in DEFAULT_SETTINGS.items()
        }

    def authorize_state(self, state, *, auth_session_hash=None, write=True):
        return self.ledger.authorize(
            state.owner_user_id,
            state.authz_version,
            write=write,
            auth_session_hash=auth_session_hash or state.auth_session_hash,
        )

    def check_side_effects(self, state):
        self.authorize_state(state, write=True)
        with self.kb_store.connection(state.owner_user_id) as db:
            private = db.execute(
                "SELECT state FROM agent_turns WHERE turn_id=?", (state.turn_id,)
            ).fetchone()
            meta = self.journal.metadata(db, state.turn_id)
        state.cancelled |= bool(meta.get("cancelRequested"))
        if private is None or private[0] in TERMINAL_STATES:
            state.terminal = True
            state.cancelled = private is None or private[0] == "cancelled"
            state.allow_new_side_effects = False
        if state.terminal or state.cancelled or state.cancel_event.is_set():
            raise asyncio.CancelledError
        if state.connection_id is not None and not self.streams._lease_current(
            state, state.connection_id, state.fence
        ):
            state.allow_new_side_effects = False
            state.superseded_event.set()
            raise fail("stream_conflict")
        if not state.allow_new_side_effects:
            raise fail("stream_conflict")

    async def wait_connected(self, state):
        while not state.allow_new_side_effects:
            if state.terminal or state.cancelled or state.cancel_event.is_set():
                raise asyncio.CancelledError
            self.authorize_state(state, write=True)
            await self.reconcile_disconnect_deadline(state.turn_id)
            try:
                await asyncio.wait_for(state.connected.wait(), timeout=self.streams.tick)
            except TimeoutError:
                pass
        self.check_side_effects(state)

    def verify_sources(self, state, source_ids, *, excerpt=True):
        self.authorize_state(state, write=True)
        self.session(state.owner_user_id, state.session_id)
        self.journal.verify_sources(state.owner_user_id, source_ids, excerpt=excerpt)

    def finalize_completed_turn(self, owner, turn_id):
        with self.kb_store.connection(owner) as db:
            meta = self.journal.metadata(db, turn_id)
            private = db.execute(
                "SELECT state FROM agent_turns WHERE turn_id=?", (turn_id,)
            ).fetchone()
        if private is None or private[0] not in TERMINAL_STATES:
            raise fail("idempotency_conflict")
        settlement = self.ledger.settle_turn_if_reconciled(
            turn_id, error_code=meta.get("errorCode")
        )
        if meta.get("completionPending"):
            with self.kb_store.transaction(owner) as db:
                # A competing recovery may already have appended the terminal.
                current = self.journal.metadata(db, turn_id)
                if current.get("completionPending"):
                    self.journal.append(
                        owner,
                        turn_id,
                        "turn.completed",
                        dict(status=private[0], settlementState=settlement["settlement_state"]),
                    )
        return settlement

    def state(self, owner, turn_id):
        ledger = self.ledger.turn(turn_id, owner_user_id=owner)
        session = self.session(owner, ledger["session_id"])
        if session["archived_at"] is not None:
            raise fail("stream_resume_unavailable")
        with self.kb_store.connection(owner) as db:
            turn = db.execute("SELECT * FROM agent_turns WHERE turn_id=?", (turn_id,)).fetchone()
            meta = self.journal.metadata(db, turn_id)
        if turn is None:
            raise fail("not_found")
        if ledger["state"] == "released" and turn["state"] not in TERMINAL_STATES:
            self.journal.append(
                owner,
                turn_id,
                "turn.completed",
                dict(status="cancelled", settlementState="settled"),
            )
            with self.kb_store.connection(owner) as db:
                turn = db.execute(
                    "SELECT * FROM agent_turns WHERE turn_id=?", (turn_id,)
                ).fetchone()
        if turn["state"] in TERMINAL_STATES and (
            ledger["state"] in {"reserved", "running"} or meta.get("completionPending")
        ):
            self.finalize_completed_turn(owner, turn_id)
        state = self.states.get(turn_id)
        if state is None:
            state = TurnRuntimeState(turn_id, owner, ledger["session_id"], ledger["authz_version"])
            state.terminal = turn["state"] in TERMINAL_STATES
            state.cancelled = turn["state"] == "cancelled" or bool(meta.get("cancelRequested"))
            state.fence = meta.get("fence", 0)
            state.disconnect_deadline = meta.get("disconnectDeadline")
            self.states[turn_id] = state
        elif turn["state"] in TERMINAL_STATES:
            state.terminal = True
            state.cancelled = turn["state"] == "cancelled"
            state.allow_new_side_effects = False
        self.prune_states()
        return state

    def prune_states(self):
        # Active executions and responses keep their exact state objects. Idle
        # terminal turns can always be reconstructed from their durable journal.
        terminal = [
            identity
            for identity, state in self.states.items()
            if state.terminal
            and state.connection_id is None
            and (state.task is None or state.task.done())
        ]
        for identity in terminal[: -self.max_terminal_states]:
            self.states.pop(identity, None)

    async def turn_status(self, owner, turn_id):
        row = self.ledger.turn(turn_id, owner_user_id=owner)
        self.session(owner, row["session_id"])
        with self.kb_store.connection(owner) as db:
            private = db.execute(
                "SELECT state FROM agent_turns WHERE turn_id=?", (turn_id,)
            ).fetchone()
        if private is not None:
            self.state(owner, turn_id)
            await self.reconcile_disconnect_deadline(turn_id)
            with self.kb_store.connection(owner) as db:
                private = db.execute(
                    "SELECT state FROM agent_turns WHERE turn_id=?", (turn_id,)
                ).fetchone()
        row = self.ledger.turn(turn_id, owner_user_id=owner)
        status = (
            private[0]
            if private is not None
            else ("cancelled" if row["state"] == "released" else row["state"])
        )
        return dict(
            turnId=turn_id,
            sessionId=row["session_id"],
            state=status,
            settlementState="settled" if row["state"] in {"settled", "released"} else "pending",
        )

    def start_turn(self, state):
        if self._closed:
            raise fail("internal_error")
        if state.task is None and not state.terminal:
            state.task = asyncio.create_task(self._execute(state))
            state.monitor = asyncio.create_task(self._monitor(state))

    async def _monitor(self, state):
        # Backpressure can suspend the response iterator indefinitely. Execution
        # authorization must still be monitored while model/tool I/O is pending.
        while not state.terminal:
            try:
                self.authorize_state(state, write=True)
            except AgentRuntimeError:
                state.revoked_event.set()
                await self.cancel_turn(state.turn_id)
                return
            if state.connection_id is not None and not self.streams._lease_current(
                state, state.connection_id, state.fence
            ):
                state.superseded_event.set()
                state.allow_new_side_effects = False
                state.cancel_event.set()
                state.thread_cancel_event.set()
                if state.task is not None:
                    state.task.cancel()
                return
            await asyncio.sleep(self.streams.tick)

    async def emit(self, state, event_type, payload, *, source_ids=(), excerpt=True):
        await self.wait_connected(state)
        async with state.lock:
            self.check_side_effects(state)
            if event_type in CONTENT_EVENTS:
                self.verify_sources(state, source_ids, excerpt=excerpt)
            self.journal.append(
                state.owner_user_id, state.turn_id, event_type, payload, source_ids=source_ids
            )
            state.changed.set()

    async def _execute(self, state):
        try:
            await self.wait_connected(state)
            with self.kb_store.connection(state.owner_user_id) as db:
                turn = db.execute(
                    "SELECT state FROM agent_turns WHERE turn_id=?", (state.turn_id,)
                ).fetchone()
                meta = self.journal.metadata(db, state.turn_id)
            if turn[0] != "prepared" or state.cancelled:
                # A restarted worker cannot infer which arbitrary adapter effects
                # ran. Never execute a recovered running turn a second time.
                await self.cancel_turn(state.turn_id)
                return
            self.check_side_effects(state)
            self.ledger.control_call(self.control_store.mark_turn_running, state.turn_id)
            with self.kb_store.transaction(state.owner_user_id) as db:
                claimed = db.execute(
                    "UPDATE agent_turns SET state='running' WHERE turn_id=? AND state='prepared'",
                    (state.turn_id,),
                ).rowcount
            if not claimed:
                return
            await self.emit(
                state,
                "turn.started",
                dict(
                    sessionId=state.session_id,
                    messageId=f"{state.turn_id}:assistant",
                    reservationId=state.turn_id,
                ),
            )
            await self.emit(state, "thinking.delta", dict(phase="retrieving", status="started"))
            body = meta["request"]
            query = body["message"]
            tool = body.get("tool", "kb_decision_search")
            arguments = body.get("arguments", {"query": query})
            if "tool" not in body and query.startswith("@研究查询"):
                tool = "research_query_draft"
                arguments = dict(
                    query=query.removeprefix("@研究查询").strip(),
                    days=30,
                    studyId=self.session(state.owner_user_id, state.session_id)["study_id"],
                )
            evidence = await self.skills.call(state, tool, arguments)
            await self.emit(state, "thinking.delta", dict(phase="retrieving", status="completed"))
            context = SkillContext(self.skills, state)
            if self.answer_generator is None:
                hits = evidence.data.get("hits", [])
                text = "\n\n".join(hit["text"] for hit in hits) or (
                    "Research query draft is ready for your confirmation."
                    if tool == "research_query_draft"
                    else "No matching evidence was found in the enabled sources."
                )
                answer = dict(text=text, citations=list(evidence.citations))
            else:
                await context.checkpoint()
                self.verify_sources(state, state.source_ids, excerpt=not evidence.source_archived)
                answer = self.answer_generator(context=context, query=query, evidence=evidence)
                if inspect.isawaitable(answer):
                    answer = await answer
            pieces, proposals, citations = [], [], []

            async def consume(value):
                if isinstance(value, str):
                    value = {"text": value}
                if type(value) is not dict or set(value) - {
                    "text",
                    "citations",
                    "memory_proposals",
                }:
                    raise fail("invalid_request")
                text = value.get("text", "")
                new_proposals = value.get("memory_proposals", [])
                new_citations = value.get("citations", [])
                if (
                    not isinstance(text, str)
                    or type(new_proposals) is not list
                    or any(not isinstance(body, str) for body in new_proposals)
                    or type(new_citations) is not list
                ):
                    raise fail("invalid_request")
                refs = tuple(state.source_ids)
                for payload in split_message_delta_chunks(
                    text,
                    turn_id=state.turn_id,
                    message_id=f"{state.turn_id}:assistant",
                    at=self.clock(),
                ):
                    await self.emit(state, "message.delta", payload, source_ids=refs)
                pieces.append(text)
                proposals.extend(new_proposals)
                citations.extend(new_citations)

            if hasattr(answer, "__aiter__"):
                async for piece in answer:
                    await consume(piece)
            else:
                await consume(answer)
            for citation in citations:
                validated, refs = self.validate_citation(state, citation)
                await self.emit(
                    state,
                    "citation.attached",
                    dict(
                        messageId=f"{state.turn_id}:assistant", citationId=str(uuid4()), **validated
                    ),
                    source_ids=refs,
                )
            await self.wait_connected(state)
            async with state.lock:
                self.check_side_effects(state)
                self.verify_sources(state, state.source_ids)
                # Hold the authoritative auth transaction through private commits,
                # with no I/O/await inside. Revocation serializes at this boundary.
                with self.control_store.transaction() as control:
                    self.ledger.authorize(
                        state.owner_user_id,
                        state.authz_version,
                        write=True,
                        auth_session_hash=state.auth_session_hash,
                        db=control,
                    )
                    with self.kb_store.transaction(state.owner_user_id):
                        self.check_side_effects(state)
                        self.kb_store.append_message(
                            state.owner_user_id,
                            state.session_id,
                            "".join(pieces),
                            turn_id=state.turn_id,
                            message_id=f"{state.turn_id}:assistant",
                            source_ids=state.source_ids,
                            now=self.clock(),
                        )
                        self._memories(state, proposals)
                        self._index_session(state)
                        self.journal.update_metadata(
                            state.owner_user_id,
                            state.turn_id,
                            errorCode=None,
                            completionPending=True,
                        )
                        # Memories and irreversible private completion share one
                        # commit. The wire terminal follows control settlement;
                        # recovery can finish it without re-executing anything.
                        with self.kb_store.connection(state.owner_user_id) as db:
                            db.execute(
                                "UPDATE agent_turns SET state='completed',completed_at=? WHERE turn_id=?",
                                (self.clock(), state.turn_id),
                            )
                state.terminal, state.allow_new_side_effects = True, False
                self.finalize_completed_turn(state.owner_user_id, state.turn_id)
                state.changed.set()
        except asyncio.CancelledError:
            if not state.terminal and not state.superseded_event.is_set():
                await self.cancel_turn(state.turn_id)
        except Exception as exc:
            code = exc.code if isinstance(exc, AgentRuntimeError) else "internal_error"
            if not state.terminal:
                if state.superseded_event.is_set() and code == "stream_conflict":
                    return
                if code in {"unauthenticated", "authz_stale", "forbidden"}:
                    await self.cancel_turn(state.turn_id)
                else:
                    async with state.lock:
                        await self._finish_locked(state, "failed", code)

    def validate_citation(self, state, citation):
        if (
            type(citation) is not dict
            or set(citation) - {"url", "resourceId"}
            or len(citation) != 1
        ):
            raise fail("invalid_request")
        if "url" in citation:
            return {"url": public_url(citation["url"])}, ()
        with self.kb_store.connection(state.owner_user_id) as db:
            row = db.execute(
                "SELECT * FROM kb_nodes WHERE node_id=?", (citation["resourceId"],)
            ).fetchone()
            if row is None:
                raise fail("not_found")
            source = db.execute(
                "SELECT * FROM kb_sources WHERE source_key=?", (row["source_id"],)
            ).fetchone()
            context = SkillContext(self.skills, state)
            settings = self.skills.settings(context)
            if (
                source is None
                or not self.skills._allowed_source(
                    db, context, source, settings, for_note=bool(row["note_id"])
                )
                or row["note_id"]
                and not settings["use_notes"]
                or row["memory_id"]
                and not settings["use_global_memory"]
            ):
                raise fail("not_found")
            refs = {row["source_id"]} | {
                r[0]
                for r in db.execute(
                    "SELECT source_id FROM agent_source_refs WHERE target_type='node' AND target_id=?",
                    (citation["resourceId"],),
                )
            }
            if row["note_id"]:
                refs.add(self.skills._note_source(context, row["note_id"], row["source_id"]))
        self.verify_sources(state, refs)
        return citation, tuple(refs)

    def _memories(self, state, proposals):
        if not isinstance(proposals, list):
            raise fail("invalid_request")
        for body in proposals:
            if not isinstance(body, str) or not body.strip() or len(body.encode()) > 40_000:
                raise fail("invalid_request")
            self.check_side_effects(state)
            self.verify_sources(state, state.source_ids)
            session = self.session(state.owner_user_id, state.session_id)
            if session["memory_mode"] == "auto_commit_with_undo" and session["consent_version"]:
                identity = self.kb_store.auto_commit_memory(
                    state.owner_user_id,
                    state.session_id,
                    body,
                    source_ids=state.source_ids,
                    now=self.clock(),
                )
                self.journal.append(
                    state.owner_user_id,
                    state.turn_id,
                    "memory.updated",
                    dict(memoryId=identity, version=1, operation="created"),
                    source_ids=state.source_ids,
                )
            else:
                identity = self.kb_store.propose_memory(
                    state.owner_user_id,
                    state.session_id,
                    body,
                    source_ids=state.source_ids,
                    now=self.clock(),
                )
                self.journal.append(
                    state.owner_user_id,
                    state.turn_id,
                    "memory.proposed",
                    dict(proposalId=identity, body=body),
                    source_ids=state.source_ids,
                )

    def _index_session(self, state):
        owner = state.owner_user_id
        with self.kb_store.transaction(owner) as db:
            rows = db.execute(
                "SELECT * FROM agent_messages WHERE session_id=? ORDER BY created_at,message_id",
                (state.session_id,),
            ).fetchall()
            refs = {source for row in rows for source in json.loads(row["source_refs_json"])}
            self.verify_sources(state, refs)
            session = self.session(owner, state.session_id)
            tree = build_session_tree(
                dict(
                    session_id=state.session_id,
                    title=session["title"],
                    messages=[
                        dict(body=row["body"], source_ids=json.loads(row["source_refs_json"]))
                        for row in rows
                    ],
                ),
                study_id=session["study_id"],
            )
            key = f"session:{state.session_id}"
            old = db.execute(
                "SELECT source_version FROM kb_sources WHERE source_key=?", (key,)
            ).fetchone()
            version = int(old[0]) + 1 if old else 1
            self.kb_store.upsert_kb_source(
                owner,
                state.session_id,
                source_key=key,
                source_type="session",
                source_version=version,
                study_id=session["study_id"],
                source_refs=refs,
                now=self.clock(),
            )
            old_nodes = [
                row[0]
                for row in db.execute("SELECT node_id FROM kb_nodes WHERE source_id=?", (key,))
            ]
            if old_nodes:
                self.kb_store._delete_nodes(db, old_nodes)
            for node in tree.nodes:
                if node.level == 0:
                    continue
                self.kb_store.upsert_kb_node(
                    owner,
                    node.node_id,
                    key,
                    source_version=version,
                    source_refs=refs,
                    level=node.level,
                    kind=node.node_kind,
                    retention_class="source_excerpt",
                    title=node.title,
                    body=node.body,
                    study_id=session["study_id"],
                    session_id=state.session_id,
                    parent_node_id=node.parent_id if node.level > 1 else None,
                    now=self.clock(),
                )

    async def reconcile_disconnect_deadline(self, turn_id):
        return await self.streams.reconcile_disconnect_deadline(turn_id)

    async def cancel_turn(self, turn_id, *, authorize=None):
        state = self.states.get(turn_id)
        if state is None:
            row = self.ledger.turn(turn_id)
            state = self.state(row["owner_user_id"], turn_id)
        async with state.lock:
            if authorize is not None:
                authorize()
            self.state(state.owner_user_id, turn_id)
            was_terminal = state.terminal
            if not was_terminal:
                await self.cancel_locked(state)
            return not was_terminal

    async def cancel_locked(self, state):
        if state.terminal:
            return
        with self.kb_store.transaction(state.owner_user_id) as db:
            private = db.execute(
                "SELECT state FROM agent_turns WHERE turn_id=?", (state.turn_id,)
            ).fetchone()
            if private[0] in TERMINAL_STATES:
                state.terminal = True
                state.cancelled = private[0] == "cancelled"
                state.allow_new_side_effects = False
                return
            self.journal.update_metadata(
                state.owner_user_id,
                state.turn_id,
                cancelRequested=True,
                errorCode="cancelled",
                disconnectDeadline=None,
            )
        state.cancelled, state.allow_new_side_effects = True, False
        state.cancel_event.set()
        state.thread_cancel_event.set()
        state.connected.set()
        if (
            state.task is not None
            and state.task is not asyncio.current_task()
            and not state.task.done()
        ):
            state.task.cancel()
        await self._finish_locked(state, "cancelled", "cancelled")

    async def _finish_locked(self, state, status, error_code):
        # prepared is proof of no send; sent_unknown is never downgraded.
        with self.control_store.connection() as db:
            prepared = db.execute(
                "SELECT call_id FROM wb_agent_calls WHERE turn_id=? AND state='prepared'",
                (state.turn_id,),
            ).fetchall()
        for row in prepared:
            try:
                self.ledger.mark_call_not_started(row[0])
            except AgentRuntimeError as exc:
                if exc.code != "idempotency_conflict":
                    raise
        ledger_code = (
            error_code
            if error_code
            in {
                "cancelled",
                "provider_unavailable",
                "tool_failed",
                "internal_error",
                "authz_stale",
                "quota_exceeded",
            }
            else "internal_error"
        )
        with self.kb_store.transaction(state.owner_user_id) as db:
            private = db.execute(
                "SELECT state FROM agent_turns WHERE turn_id=?", (state.turn_id,)
            ).fetchone()
            if private[0] in TERMINAL_STATES:
                state.terminal = True
                state.cancelled = private[0] == "cancelled"
                state.allow_new_side_effects = False
                return
            self.journal.append(
                state.owner_user_id, state.turn_id, "error", safe_error_payload(error_code)
            )
            self.journal.update_metadata(
                state.owner_user_id, state.turn_id, errorCode=ledger_code, completionPending=True
            )
            db.execute(
                "UPDATE agent_turns SET state=?,completed_at=? WHERE turn_id=?",
                (status, self.clock(), state.turn_id),
            )
        state.terminal, state.allow_new_side_effects = True, False
        state.disconnect_deadline = None
        self.finalize_completed_turn(state.owner_user_id, state.turn_id)
        state.changed.set()

    def notify_authz_revoked(self, owner_user_id):
        tasks = []
        for state in self.states.values():
            if state.owner_user_id == owner_user_id:
                state.revoked_event.set()
                state.allow_new_side_effects = False
                state.cancel_event.set()
                state.thread_cancel_event.set()
                if not state.terminal:
                    tasks.append(asyncio.create_task(self.cancel_turn(state.turn_id)))
        return tasks

    async def aclose(self):
        self._closed = True
        for state in list(self.states.values()):
            if not state.terminal and not state.superseded_event.is_set():
                await self.cancel_turn(state.turn_id)
        tasks = [
            task
            for state in self.states.values()
            for task in (state.task, state.watcher, state.monitor)
            if task is not None and task is not asyncio.current_task()
        ]
        for task in tasks:
            if not task.done():
                task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)

    def session_detail(self, owner, session_id):
        session = self.session(owner, session_id)
        if session["archived_at"] is not None:
            records = load_cold_session(self.kb_store, owner, session_id, now=self.clock())
            messages = [record["row"] for record in records if record["table"] == "agent_messages"]
        else:
            with self.kb_store.connection(owner) as db:
                messages = [
                    dict(row)
                    for row in db.execute(
                        "SELECT * FROM agent_messages WHERE session_id=? ORDER BY created_at,message_id",
                        (session_id,),
                    )
                ]
        with self.kb_store.connection(owner) as db:
            refs = [
                row[0]
                for row in db.execute(
                    "SELECT source_id FROM agent_source_refs WHERE target_type='session' AND target_id=?",
                    (session_id,),
                )
            ]
        try:
            self.journal.verify_sources(owner, refs)
        except AgentRuntimeError:
            session.update(title="", summary="", notepad_json="{}")
        for message in messages:
            try:
                self.journal.verify_sources(owner, json.loads(message["source_refs_json"]))
            except AgentRuntimeError:
                message.update(body="", source_refs_json="[]", source_redacted=True)
        return dict(
            sessionId=session_id,
            title=session["title"],
            studyId=session["study_id"],
            memoryMode=session["memory_mode"],
            messages=messages,
        )
