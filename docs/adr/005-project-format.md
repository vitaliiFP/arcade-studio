# ADR 005 · Versioned portable project and resource ownership

**Status** · Implemented. Pending explicit owner acceptance.

## Context and decision

Use a versioned JSON envelope with embedded media. A ZIP container would reduce encoding overhead but add extraction and validation complexity for the bounded portfolio workload. IndexedDB commits each encoded document and its assets together.

## Consequences and validation

Imports check version, media type, size and document references before switching. Retained history keeps resources through snapshot ownership. Old V1 documents may omit new optional fields. Codec tests and cross-framework E2E tests cover format and resources.
