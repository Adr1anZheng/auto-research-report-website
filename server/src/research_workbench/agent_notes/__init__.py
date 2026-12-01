"""Private Notes, scoped credentials, and consent-controlled memory routes."""

from .api import NotesRoute, build_agent_notes_router
from .hmac_auth import HMACAuthenticator, IntegrationPrincipal, canonical_string, verify
from .memories_api import MemoriesService
from .service import NotesService
from .validation import (
    NotesError,
    NoteValidationError,
    parse_strict_json_bytes,
    validate_batch,
    validate_identity,
    validate_note_event,
)

__all__ = [
    "HMACAuthenticator",
    "IntegrationPrincipal",
    "MemoriesService",
    "NoteValidationError",
    "NotesError",
    "NotesRoute",
    "NotesService",
    "build_agent_notes_router",
    "canonical_string",
    "parse_strict_json_bytes",
    "validate_batch",
    "validate_identity",
    "validate_note_event",
    "verify",
]
