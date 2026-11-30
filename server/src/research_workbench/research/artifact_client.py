"""Streaming adapter for the fixed v1 engine client; no change to wire protocol."""

import hashlib
from time import monotonic

import httpx

from .engine_client import EngineClient as MetadataClient
from .engine_client import EngineError, _content_type


class EngineClient(MetadataClient):
    def artifacts(self, snapshot):
        if self.http is None or snapshot["status"] != "complete":
            raise EngineError("engine_protocol_error")
        # Existing RemoteDispatcher passes this lazy source to archive_result.
        return lambda fmt: self.artifact_chunks(snapshot, fmt)

    def artifact_chunks(self, snapshot, fmt):
        manifest = snapshot["artifacts"].get(fmt)
        if manifest is None:
            raise EngineError("engine_artifact_invalid")
        try:
            path = self._path(snapshot["executionId"]) + "/artifacts/" + fmt
            with self._stream("GET", path, artifact=True) as (response, deadline):
                length = response.headers.get("content-length", "")
                if (
                    response.status_code != 200
                    or response.headers.get("content-encoding", "identity") != "identity"
                    or not _content_type(response.headers.get("content-type", ""), fmt)
                    or not length.isascii()
                    or not length.isdecimal()
                    or len(length) > 10
                    or int(length) != manifest["bytes"]
                    or response.headers.get("etag", "").strip('"') != manifest["sha256"]
                ):
                    raise EngineError("engine_artifact_invalid")
                size = 0
                digest = hashlib.sha256()
                for part in response.iter_bytes(chunk_size=65536):
                    if monotonic() > deadline or size + len(part) > manifest["bytes"]:
                        raise EngineError("engine_artifact_invalid")
                    size += len(part)
                    digest.update(part)
                    yield part
                if (
                    monotonic() > deadline
                    or size != manifest["bytes"]
                    or digest.hexdigest() != manifest["sha256"]
                ):
                    raise EngineError("engine_artifact_invalid")
        except httpx.HTTPError:
            raise EngineError("engine_unavailable") from None
