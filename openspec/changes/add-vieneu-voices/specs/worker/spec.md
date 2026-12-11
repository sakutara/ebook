## ADDED Requirements

### Requirement: Worker serves the high-quality voice files and the voice catalog
The Worker SHALL serve every key under `tts/` publicly. Keys under `tts/vieneu-v<n>/` SHALL support Range requests (206, 416) and answer with `public, max-age=31536000, immutable`; `tts/voice-catalog.json` SHALL answer with `public, max-age=300` and an ETag. The model files SHALL NOT be writable through the admin API.

#### Scenario: worker.tts.public
- **WHEN** an anonymous GET asks for a key under `tts/`
- **THEN** the object is returned, and a missing key answers 404

#### Scenario: worker.tts.range
- **WHEN** a GET with `Range: bytes=a-b` asks for a file under `tts/vieneu-v1/`
- **THEN** the answer is 206 with `Content-Range: bytes a-b/size`, and a range beyond the size gives 416

#### Scenario: worker.tts.cache
- **WHEN** a model file and the catalog are requested
- **THEN** the model file is immutable for a year and the catalog has `max-age=300`

#### Scenario: worker.tts.model-not-admin
- **WHEN** an authenticated admin PUT targets `tts/vieneu-v1/<file>`
- **THEN** it is rejected like any other key outside the allowed list

### Requirement: Admin can publish the voice catalog and a book glossary
The admin API SHALL accept `PUT tts/voice-catalog.json` and `PUT books/<slug>/voice_glossary.json` with the Bearer token and the existing `ADMIN_KEY` check, and for the catalog SHALL honour `If-Match` against the stored ETag, answering 412 on a mismatch.

#### Scenario: worker.admin.catalog.put
- **WHEN** an authenticated PUT sends the catalog with a matching `If-Match`
- **THEN** it is stored and the new ETag is returned

#### Scenario: worker.admin.catalog.conflict
- **WHEN** the `If-Match` value is older than the stored ETag
- **THEN** the answer is 412 and nothing is stored

#### Scenario: worker.admin.glossary.put
- **WHEN** an authenticated PUT targets `books/<slug>/voice_glossary.json`
- **THEN** it is stored, and a bad slug is rejected

### Requirement: Worker accepts the high-quality engine in listen sessions
The listen ingest SHALL accept the engine `vieneu` together with `tinyvoca` and `system` and SHALL still reject any other engine, with no schema migration.

#### Scenario: worker.listens.vieneu
- **WHEN** a batch holds items with engine `vieneu`, `tinyvoca` and `system`
- **THEN** all three are accepted and stored by engine, and an item with engine `other` is rejected
