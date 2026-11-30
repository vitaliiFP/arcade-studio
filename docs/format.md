# Local and portable project format

The IndexedDB database stores immutable project records by project ID, each with an integer revision and a version-1 local document. A compare-and-write transaction commits the document and its embedded resources together. A different tab's newer revision causes a conflict and does not overwrite the saved record. Select **Export** to recover a draft or **Reload saved** to discard it explicitly. IndexedDB is scoped to the browser origin and can be cleared or evicted.

A portable **.arcade.json** file contains a single object with `kind: "arcade-studio-project"`, `schemaVersion: 1` and `project`. The project contains one entry scene, its ordered root/child links, settings, asset IDs and optional gameplay, logic, animation and audio sections. An entity can also contain a text component with content, size, color, opacity, alignment and an optional variable ID. The updated codec accepts V1 documents that omit text and the optional sections. Future version numbers are rejected until a migration is available.

Built-in assets use the IDs `ship`, `drone` and `beacon`. Uploaded PNG, JPEG and WebP images and MP3, WAV or Ogg audio are embedded as MIME-checked base64 data URLs. Each upload is capped at 2 MiB. Images are capped at 4096 × 4096. The complete import file limit is 12 MiB. The decoder validates types, references, limits, the supported version, and image decoding before opening a separate local copy. Import changes the local project ID and preserves content and internal IDs.

Standalone HTML embeds only the document, browser runner and shared runtime. It uses Canvas2D and runs offline from an ordinary file browser or a static server. Project HTML and the portable editor file have distinct formats.
