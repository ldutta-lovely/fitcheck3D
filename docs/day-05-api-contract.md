# FitCheck 3D — Frontend–Backend API Contract

## 1. Document Information

- Version: 0.1.0
- Status: DRAFT
- Milestone: Day 5 — Team Sync #1
- Frontend owner: Member 1
- Backend owner: Member 2
- Frontend branch: front-end
- Backend branch: back-end
- Frontend baseline: bb00097
- Frontend approval: Pending
- Backend approval: Pending

This document defines the proposed API contract between
the FitCheck 3D frontend and backend.

See the [backend comparison](day-05-backend-review.md) for the
implemented wire formats, local fixtures and open integration decisions.

The contract must not be marked LOCKED until both
members have approved the agreed specification.

## 2. Objective

Establish consistent request and response formats,
validation rules, authentication requirements,
authorization boundaries and error handling for
frontend–backend integration.

The existing frontend continues using local data
until the scheduled API integration milestones.

## 3. API Conventions

- Base path: /api
- Request format: JSON
- Response format: JSON
- Content-Type: application/json
- Currency: INR
- Monetary values: rupees
- Commission rates: percentages
- Timestamps: Unix milliseconds
- Identifiers: opaque strings
- Production transport: HTTPS

Successful DELETE responses with HTTP 204 have
no response body.

Authentication transport and session management
remain subject to agreement with Member 2.

## 4. Route and Access Contract

| Method | Route | Success | Access |
|--------|-------|---------|--------|
| GET | /api/catalog | 200 | Public |
| POST | /api/parse-url | 200 | Public, rate-limited |
| GET | /api/looks | 200 | Authenticated owner |
| POST | /api/looks | 201 | Authenticated owner |
| DELETE | /api/looks/{id} | 204 | Authenticated owner |
| POST | /api/clicks | 201 | Public, rate-limited |
| GET | /api/clicks | 200 | Authorized partner |

All protected routes require server-side authorization.

Frontend visibility controls are not considered
an authorization mechanism.

## 5. Endpoint Behaviour

### 5.1 GET /api/catalog

Retrieve catalog products.

Optional query parameters:

- gender
- slot
- platform
- q
- limit
- cursor

Success response:

    {
      "items": [],
      "nextCursor": null
    }

Search matches title, brand and fabric.

A request without filters returns all applicable
catalog entries, subject to pagination.

An empty result is a successful HTTP 200 response.

### 5.2 POST /api/parse-url

Import a product from a supported retailer URL.

Request:

    {
      "url": "https://www.myntra.com/kurtas/demo-kurta",
      "fallbackGender": "female"
    }

The url field is required.
The fallbackGender field is optional.

Success response:

    {
      "item": {}
    }

The item follows the ParsedItem schema defined
in the subsequent schema section.

Unsupported retailer URLs return HTTP 422.

### 5.3 GET /api/looks

Retrieve saved looks belonging to the authenticated
account.

Optional query parameters:

- limit
- cursor

Success response:

    {
      "items": [],
      "nextCursor": null
    }

The server determines ownership from the authenticated
identity, not from a client-supplied owner identifier.

### 5.4 POST /api/looks

Save an outfit and its associated body settings.

Request body: LookDraft

Success response:

    {
      "look": {}
    }

The look follows the SavedLook schema.

The server assigns the persistent look identifier
and creation timestamp.

The client supplies a stable clientId for each
individual save action.

### 5.5 DELETE /api/looks/{id}

Delete a saved look belonging to the authenticated
account.

The id is supplied in the URL path.

Success:

- HTTP 204
- Empty response body

A missing look or a look outside the caller's
ownership returns HTTP 404.

### 5.6 POST /api/clicks

Record an outbound affiliate purchase click.

Request:

    {
      "eventId": "dbf55fd0-7d18-4011-bb7c-189ca82f46db",
      "itemId": "demo-kurta-001",
      "size": "M"
    }

The size field may be null.

Success response:

    {
      "eventId": "dbf55fd0-7d18-4011-bb7c-189ca82f46db",
      "accepted": true
    }

The backend derives pricing and commission
information from trusted product records.

Client-supplied prices and commission values
must not determine financial calculations.

A click acknowledgement does not represent
a completed purchase or confirmed revenue.

### 5.7 GET /api/clicks

Retrieve click records visible to an authorized
partner.

Optional query parameters:

- limit
- cursor

Success response:

    {
      "items": [],
      "nextCursor": null
    }

The server restricts results to the partner's
authorized records.

An authenticated account without partner
authorization receives HTTP 403.

## 6. Pagination Contract

Applies to:

- GET /api/catalog
- GET /api/looks
- GET /api/clicks

Proposed rules:

- Default limit: 20
- Minimum limit: 1
- Maximum limit: 50
- Limit must be an integer.
- Cursor is optional.
- Cursor is an opaque string.
- The frontend returns cursors unchanged.
- nextCursor is null when no further page exists.
- Empty results return HTTP 200.
- Invalid pagination parameters return HTTP 400.

The backend must maintain deterministic ordering
and enforce the original query and authorization
scope when processing pagination cursors.

## 7. Current Implementation Boundary

Day 5 defines the API contract and offline fixtures.

It does not introduce:

- Live HTTP integration.
- Backend authentication implementation.
- Cloud storage of body profiles.
- Retailer scraping implementation.
- Production affiliate tracking.
- Changes to existing frontend behaviour.

All endpoint behaviour remains proposed until
Member 2 approves the contract.

## 8. Shared Data Types

These definitions describe JSON data structures.
The frontend remains a JavaScript application.

### 8.1 Enumerations

| Type | Allowed values |
|------|----------------|
| Gender | female, male |
| Slot | top, bottom, dress |
| Platform | myntra, amazon, flipkart, meesho, other |
| Fit | snug, regular, relaxed, oversized |
| OutfitMode | separates, dress |
| Pattern | cotton, linen, denim, stripes, checks, blockprint, floral, graphic |

### 8.2 Garment Style Identifiers

| Slot | Allowed styles |
|------|----------------|
| top | tshirt, oversized_tee, shirt, kurta, hoodie, croptop, blazer |
| bottom | jeans, trousers, palazzo, skirt, joggers, shorts |
| dress | midi_dress, mini_dress, tube_dress, anarkali |

Female-only garment styles:

- croptop
- palazzo
- skirt
- midi_dress
- mini_dress
- tube_dress
- anarkali

The style must match the declared slot and gender.

### 8.3 Body Shape Identifiers

| Gender | Allowed shapes |
|--------|----------------|
| female | slim, balanced, pear, athletic, apple |
| male | slim, balanced, athletic, broad, apple |

### 8.4 Skin Tone Identifiers

- porcelain
- light
- wheatish
- tan
- brown
- espresso

These identifiers correspond to the existing
frontend configuration in src/types/schema.js.

## 9. Product Schema

### 9.1 Base Product

    type Product = {
      id: string;
      title: string;
      brand: string | null;
      platform: Platform;
      gender: Gender;
      slot: Slot;
      style: string;
      color: string;
      pattern: Pattern;
      price: number | null;
      currency: 'INR';
      commissionRate: number | null;
      url: string;
      thumbnailUrl: string | null;
    };

### 9.2 Field Requirements

| Field | Requirement |
|-------|-------------|
| id | Non-empty opaque product identifier |
| title | Non-empty display string |
| brand | String or null |
| platform | Supported Platform value |
| gender | Supported Gender value |
| slot | Supported Slot value |
| style | Compatible garment style |
| color | Hexadecimal color in #RRGGBB format |
| pattern | Supported Pattern value |
| price | Finite non-negative number or null |
| currency | INR |
| commissionRate | Percentage from 0 to 100 or null |
| url | Validated absolute HTTP(S) product URL |
| thumbnailUrl | Validated HTTPS image URL or null |

All fields must be present.

Nullable fields must use JSON null when their
values are unavailable.

Unknown prices must not be replaced with zero
or fabricated retailer prices.

A zero price represents an actual zero value.

Commission rates are percentages, not fractions.
For example, 8.5 represents 8.5 percent.

Monetary values support up to two decimal places.

Product identifiers must be resolvable by the
backend for click tracking requests.

## 10. Catalog Item Schema

### 10.1 Definition

    type CatalogItem = Product & {
      brand: string;
      price: number;
      fabric: string;
      mrp: number | null;
      rating: number | null;
    };

### 10.2 Additional Validation

- brand must be a non-empty string.
- price must be a finite non-negative number.
- fabric must always be a string.
- fabric may be empty when unavailable.
- mrp must be non-negative or null.
- rating must be between 0 and 5 or null.
- All inherited Product fields remain required.

Catalog items require non-null brand and price
values for frontend compatibility.

The fabric field must never be null because
catalog search uses fabric.toLowerCase().

Nullable mrp and rating values require safe
handling during future frontend integration.

### 10.3 Example Catalog Response

HTTP 200 OK

    {
      "items": [
        {
          "id": "demo-kurta-001",
          "title": "Block-Print Cotton Kurta",
          "brand": "Demo Brand",
          "platform": "myntra",
          "gender": "female",
          "slot": "top",
          "style": "kurta",
          "color": "#8f3d2e",
          "pattern": "blockprint",
          "price": 899,
          "currency": "INR",
          "commissionRate": 8.5,
          "url": "https://www.myntra.com/kurtas/demo-kurta",
          "thumbnailUrl": null,
          "fabric": "Cotton",
          "mrp": 1799,
          "rating": 4.4
        }
      ],
      "nextCursor": null
    }

This example contains synthetic demonstration data.

### 10.4 Empty Catalog Response

HTTP 200 OK

    {
      "items": [],
      "nextCursor": null
    }

### 10.5 Search Behaviour

- Case-insensitive matching.
- Leading and trailing whitespace is ignored.
- Search matches title, brand and fabric.
- Multiple filters are combined using AND.
- Missing filters do not restrict results.
- Invalid enum values return HTTP 422.
- Invalid pagination parameters return HTTP 400.

The backend must validate all query parameters.

### 10.6 Frontend Compatibility

The existing local catalog contains 22 products.

New API fields:

- currency
- thumbnailUrl

Existing frontend data and rendering logic remain
unchanged during Day 5.

Nullable-field handling will be implemented
during the assigned integration days.


## 11. Parsed Product Schema

### 11.1 Definition

    type ParsedItem = Product & {
      isCustom: true;
    };

All fields inherited from Product remain required.

### 11.2 Request Schema

    type ParseUrlRequest = {
      url: string;
      fallbackGender?: Gender;
    };

The url field must be a non-empty string.

The fallbackGender field is optional and defaults
to female when omitted.

### 11.3 Response Schema

    type ParseUrlResponse = {
      item: ParsedItem;
    };

A successful import returns HTTP 200.

### 11.4 Missing Product Information

The following fields may be null:

- brand
- price
- commissionRate
- thumbnailUrl

Unavailable retailer information must not be
replaced with fabricated values.

Garment appearance and classification may be
inferred when reliable retailer data is unavailable.

Inferred appearance is a virtual fitting estimate,
not a guarantee of actual product appearance.

### 11.5 Product Identity

The backend must issue a product identifier that
can be resolved during affiliate click tracking.

The existing browser-generated custom identifiers
are temporary local identifiers.

Backend identifier persistence and deduplication
remain subject to Member 2 approval.

### 11.6 Proposed Retailer Support

| Platform | Recognized domains |
|----------|--------------------|
| myntra | myntra.com |
| amazon | amazon.in, amazon.com, amzn.to |
| flipkart | flipkart.com, fkrt.it |
| meesho | meesho.com |

These domains reflect existing frontend detection.

The backend must maintain its own explicit
allowlist of permitted destination hostnames.

Frontend domain detection is not an SSRF
protection mechanism.

Short-link resolution requires validation of
every redirect destination before connection.

Unsupported retailers return HTTP 422.

The other platform remains a valid Product
classification but does not authorize arbitrary
server-side URL fetching.

### 11.7 Example Successful Response

HTTP 200 OK

    {
      "item": {
        "id": "parsed-demo-001",
        "title": "Imported Cotton Kurta",
        "brand": null,
        "platform": "myntra",
        "gender": "female",
        "slot": "top",
        "style": "kurta",
        "color": "#8f3d2e",
        "pattern": "blockprint",
        "price": null,
        "currency": "INR",
        "commissionRate": null,
        "url": "https://www.myntra.com/kurtas/demo-kurta",
        "thumbnailUrl": null,
        "isCustom": true
      }
    }

### 11.8 Frontend Integration Requirements

- Display unavailable prices without showing zero.
- Handle nullable brand and thumbnail values.
- Preserve the backend-issued product identifier.
- Preserve compatible garment style identifiers.
- Keep uploaded custom garment images local.
- Handle unsupported retailer responses safely.
- Preserve the existing local parser during Day 5.

No live retailer requests are introduced in Day 5.


## 12. Saved Look Schema

### 12.1 Custom Measurements

    type CustomMeasurements = {
      chest?: number;
      waist?: number;
      hip?: number;
    };

All measurements are expressed in centimetres.

Supplied measurements must be finite positive
numbers within agreed validation limits.

The complete customMeasurements field may be null.

### 12.2 LookDraft

    type LookDraft = {
      clientId: string;
      name: string;
      swatch: string;
      gender: Gender;
      heightCm: number;
      weightKg: number;
      shape: string;
      skinToneId: string;
      fitPref: Fit;
      customMeasurements: CustomMeasurements | null;
      activeOutfitMode: OutfitMode;
      topItem: CatalogItem | ParsedItem | null;
      bottomItem: CatalogItem | ParsedItem | null;
      dressItem: CatalogItem | ParsedItem | null;
    };

### 12.3 SavedLook

    type SavedLook = LookDraft & {
      id: string;
      createdAt: number;
    };

The backend generates the persistent id and
createdAt timestamp.

The client generates clientId once per save action.

The same clientId must be reused when retrying
the same save request.

All timestamps use Unix milliseconds.

### 12.4 Validation Requirements

| Field | Requirement |
|-------|-------------|
| clientId | Non-empty unique action identifier |
| name | Non-empty display string |
| swatch | Hexadecimal color in #RRGGBB format |
| gender | Supported Gender value |
| heightCm | Finite number from 122 to 198 |
| weightKg | Finite number from 35 to 150 |
| shape | Valid body shape for selected gender |
| skinToneId | Supported skin tone identifier |
| fitPref | Supported Fit value |
| customMeasurements | Valid measurement object or null |
| activeOutfitMode | separates or dress |
| topItem | Valid top garment snapshot or null |
| bottomItem | Valid bottom garment snapshot or null |
| dressItem | Valid dress garment snapshot or null |
| id | Server-generated persistent identifier |
| createdAt | Server-generated Unix millisecond timestamp |

### 12.5 Outfit Consistency

- Every populated garment must match its declared slot.
- Every populated garment must match the look gender.
- Separates mode requires at least one top or bottom.
- Dress mode requires a valid dressItem.
- Inactive garment selections may be retained.
- Male looks must not use female-only garment styles.
- Garment snapshots must preserve supported customizations.

### 12.6 Ownership and Privacy

Saved looks are private to the authenticated owner.

The backend must derive ownership from the
authenticated account.

Client-supplied ownership identifiers must not
override the authenticated identity.

Body measurements must not appear in routine
application logs.

Raw customImage data, base64 garment photographs,
local file paths and uploaded GLB assets must not
be included in saved-look API payloads.

Custom photographs and avatar files remain local
until a separate secure upload contract is agreed.

### 12.7 Persistence Behaviour

POST /api/looks creates a saved look.

A successful creation returns HTTP 201.

The response contains the complete SavedLook object.

GET /api/looks returns only looks belonging to
the authenticated account.

DELETE /api/looks/{id} removes an owned saved look
and returns HTTP 204 with no response body.

Missing or unauthorized look identifiers return
HTTP 404 without disclosing ownership information.

### 12.8 Retry Behaviour

Repeating a save request with the same clientId
and equivalent payload returns the original
saved look with HTTP 200.

Reusing the same clientId with a different
payload returns HTTP 409.

Deduplication must be scoped to the authenticated
account and enforced atomically by the backend.

### 12.9 Frontend Compatibility

The current frontend stores up to 16 saved looks
in browser localStorage.

The current frontend uses timestamp-based local
look identifiers.

The proposed API introduces:

- Stable clientId for save actions.
- Server-generated persistent identifiers.
- Server-generated creation timestamps.
- Authenticated ownership.
- Paginated saved-look retrieval.

Existing local saved looks must not be uploaded
automatically without an agreed migration policy.

Offline synchronization, server storage limits
and migration of existing browser records remain
subject to Member 2 approval.

Day 5 does not modify localStorage behaviour or
introduce live saved-look API requests.


## 13. Affiliate Click Tracking Schema

### 13.1 ClickRequest

    type ClickRequest = {
      eventId: string;
      itemId: string;
      size: string | null;
    };

The eventId identifies one individual click action.

The itemId identifies a backend-resolvable product.

The size field contains the selected garment size
or null when no size is available.

All three fields are required.

### 13.2 ClickAcknowledgement

    type ClickAcknowledgement = {
      eventId: string;
      accepted: true;
    };

A newly accepted click returns HTTP 201.

### 13.3 ClickEntry

    type ClickEntry = {
      eventId: string;
      itemId: string;
      title: string;
      platform: Platform;
      size: string | null;
      price: number | null;
      commissionRate: number | null;
      estCommission: number | null;
      timestamp: number;
    };

The backend generates the timestamp using
Unix milliseconds.

Product details and financial values are derived
from trusted backend product records.

### 13.4 Validation Requirements

| Field | Requirement |
|-------|-------------|
| eventId | Non-empty unique click action identifier |
| itemId | Existing backend-resolvable product identifier |
| title | Non-empty product display name |
| platform | Supported Platform value |
| size | Supported size string or null |
| price | Finite non-negative number or null |
| commissionRate | Percentage from 0 to 100 or null |
| estCommission | Finite non-negative number or null |
| timestamp | Server-generated Unix millisecond timestamp |

Exact supported size values and identifier length
limits remain subject to Member 2 approval.

Unknown product identifiers return HTTP 404.

Invalid field values return HTTP 422.

### 13.5 Commission Calculation

Estimated commission is calculated as:

    estCommission = price * commissionRate / 100

The backend calculates the result using decimal
arithmetic and rounds to two decimal places
using the proposed round-half-up rule.

Example:

    Product price: INR 899
    Commission rate: 8.5 percent
    Estimated commission: INR 76.42

If either price or commissionRate is unavailable,
estCommission must be null.

A null value must not be replaced with zero.

The client must not control authoritative prices,
commission rates or estimated commission values.

Estimated commission represents potential revenue,
not confirmed earnings or a completed purchase.

### 13.6 Duplicate Click Prevention

The client generates eventId once per individual
click action.

Retries of the same action reuse the original
eventId and request payload.

A new intentional click receives a new eventId.

Expected behaviour:

| Scenario | HTTP status | Result |
|----------|-------------|--------|
| New valid event | 201 | One click recorded |
| Same eventId and equivalent payload | 200 | Original acknowledgement |
| Same eventId and different payload | 409 | Conflict |
| Unknown product identifier | 404 | No click recorded |
| Invalid request values | 422 | No click recorded |
| Rate limit exceeded | 429 | Request rejected |

The backend must enforce deduplication atomically.

The public endpoint must not disclose private
information about previously recorded events.

Event identifier retention and anonymous
request scoping require Member 2 approval.

### 13.7 Partner Dashboard Access

GET /api/clicks requires an authenticated account
with appropriate partner authorization.

The backend must enforce partner-specific
record visibility.

Expected access behaviour:

- Missing authentication: HTTP 401.
- Authenticated non-partner: HTTP 403.
- Authorized partner: HTTP 200.
- No visible records: HTTP 200 with an empty list.

Frontend dashboard visibility is not a substitute
for backend authorization.

### 13.8 Privacy and Abuse Prevention

- Apply rate limiting to public click submissions.
- Validate product identifiers on the backend.
- Prevent duplicate event recording.
- Reject unauthorized partner history requests.
- Do not include body measurements in click records.
- Do not include uploaded photographs or avatar data.
- Do not expose private customer information.
- Do not interpret click events as verified sales.

Public click tracking requires additional abuse
controls before production deployment.

### 13.9 Example Click Request

POST /api/clicks

    {
      "eventId": "dbf55fd0-7d18-4011-bb7c-189ca82f46db",
      "itemId": "demo-kurta-001",
      "size": "M"
    }

HTTP 201 Created

    {
      "eventId": "dbf55fd0-7d18-4011-bb7c-189ca82f46db",
      "accepted": true
    }

### 13.10 Example Partner History Response

GET /api/clicks

HTTP 200 OK

    {
      "items": [
        {
          "eventId": "dbf55fd0-7d18-4011-bb7c-189ca82f46db",
          "itemId": "demo-kurta-001",
          "title": "Block-Print Cotton Kurta",
          "platform": "myntra",
          "size": "M",
          "price": 899,
          "commissionRate": 8.5,
          "estCommission": 76.42,
          "timestamp": 1760000001000
        }
      ],
      "nextCursor": null
    }

### 13.11 Frontend Compatibility

The existing frontend stores up to 60 click
records in browser localStorage.

The current implementation uses locally generated
click identifiers and whole-rupee commission
estimates.

The proposed API introduces:

- Stable eventId for each click action.
- Backend-resolvable itemId.
- Server-generated timestamps.
- Server-authoritative financial calculations.
- Two-decimal commission precision.
- Protected partner history.
- Paginated click records.

The future frontend integration must adapt eventId
to the existing partner dashboard record identity.

Nullable financial values must be displayed as
unavailable rather than zero.

Existing demonstration clicks must not be
automatically uploaded as genuine user events.

Day 5 does not modify the current affiliate
tracking implementation or partner dashboard.


## 14. Standard Error Response Contract

### 14.1 Error Schema

    type ApiError = {
      error: {
        code: string;
        message: string;
        requestId: string;
      };
    };

All API error responses must follow this structure.

### 14.2 Field Requirements

| Field | Requirement |
|-------|-------------|
| code | Stable machine-readable error identifier |
| message | Safe human-readable error description |
| requestId | Unique request correlation identifier |

The frontend must use HTTP status and error.code
to determine appropriate error handling.

The frontend must not depend on exact message text.

Error messages must not expose stack traces,
database queries, credentials, internal file paths
or sensitive infrastructure information.

### 14.3 Example Error Response

HTTP 422 Unprocessable Content

    {
      "error": {
        "code": "UNSUPPORTED_RETAILER",
        "message": "Choose a product URL from a supported retailer.",
        "requestId": "req-demo-001"
      }
    }

The requestId supports troubleshooting without
requiring disclosure of sensitive request data.

### 14.4 HTTP Error Status Codes

| Status | Error code | Meaning |
|--------|------------|---------|
| 400 | BAD_REQUEST | Malformed request |
| 400 | INVALID_PAGINATION | Invalid pagination parameters |
| 401 | AUTH_REQUIRED | Authentication required |
| 403 | FORBIDDEN | Insufficient authorization |
| 404 | PRODUCT_NOT_FOUND | Product unavailable |
| 404 | LOOK_NOT_FOUND | Look missing or outside ownership |
| 409 | IDEMPOTENCY_CONFLICT | Identifier reused with changed payload |
| 422 | VALIDATION_ERROR | Invalid request field values |
| 422 | UNSUPPORTED_RETAILER | Retailer URL not supported |
| 429 | RATE_LIMITED | Request rate exceeded |
| 500 | INTERNAL_ERROR | Unexpected server failure |
| 502 | RETAILER_UNAVAILABLE | Upstream retailer failure |
| 503 | SERVICE_UNAVAILABLE | API temporarily unavailable |
| 504 | RETAILER_TIMEOUT | Upstream retailer timeout |

### 14.5 Frontend Error Handling

| Status | Expected frontend behaviour |
|--------|-----------------------------|
| 400 | Display request error and correct input |
| 401 | Prompt the user to authenticate |
| 403 | Display access denied |
| 404 | Display resource unavailable |
| 409 | Stop retrying and resolve the conflict |
| 422 | Display appropriate validation guidance |
| 429 | Display rate-limit guidance |
| 500 | Display a generic service error |
| 502 | Display retailer unavailable |
| 503 | Display temporary service unavailability |
| 504 | Display retailer timeout and retry guidance |

Unknown error codes must use a safe generic
fallback message.

Network failures and invalid JSON responses
must also be handled without crashing the UI.


## 15. Retry and Idempotency Contract

### 15.1 Retry Eligibility

| Request | Proposed retry behaviour |
|---------|-------------------------|
| GET /api/catalog | Eligible for bounded transient retries |
| POST /api/parse-url | Manual retry until semantics are agreed |
| GET /api/looks | Eligible for bounded transient retries |
| POST /api/looks | Retry only with the original clientId |
| DELETE /api/looks/{id} | No automatic retry until agreed |
| POST /api/clicks | Retry only with the original eventId |
| GET /api/clicks | Eligible for bounded transient retries |

Automatic retries for write operations must remain
disabled until backend deduplication is implemented
and verified.

### 15.2 Transient Failures

Potentially retryable failures include:

- Temporary network interruption.
- HTTP 429.
- HTTP 502.
- HTTP 503.
- HTTP 504.

Retry eligibility also depends on the endpoint
and its confirmed idempotency guarantees.

HTTP 429 responses should include Retry-After
when the server can determine a retry interval.

The frontend must respect Retry-After when
provided and valid.

### 15.3 Non-Retryable Failures

The following responses must not trigger
automatic retries:

- HTTP 400.
- HTTP 401.
- HTTP 403.
- HTTP 404.
- HTTP 409.
- HTTP 422.

Authentication failures require an appropriate
authentication flow before another request.

### 15.4 Retry Limits

Proposed default policy:

- Maximum two automatic retries.
- Maximum three total attempts.
- Exponential backoff with jitter.
- Initial retry delay of one second.
- No unbounded retry loops.
- Respect server-provided Retry-After.
- Stop retries when the operation is cancelled.

Exact timeout values and retry limits require
agreement with Member 2.

### 15.5 Saved Look Idempotency

POST /api/looks uses clientId.

- New valid request: HTTP 201.
- Equivalent repeated request: HTTP 200.
- Same clientId with changed payload: HTTP 409.

Equivalent retries return the original saved look
without creating another database record.

### 15.6 Click Event Idempotency

POST /api/clicks uses eventId.

- New valid event: HTTP 201.
- Equivalent repeated event: HTTP 200.
- Same eventId with changed payload: HTTP 409.

Equivalent retries return the original
acknowledgement without recording another click.

### 15.7 Backend Requirements

The backend must enforce duplicate prevention
atomically, including concurrent requests.

Deduplication must not rely exclusively on
frontend behaviour.

Identifier retention periods, payload equivalence
rules and anonymous event scoping must be agreed
before automatic write retries are enabled.

### 15.8 Frontend Resilience Integration

Future API integration must preserve the existing
Day 4 resilience features.

Required behaviour:

- Display loading indicators during requests.
- Display an appropriate empty state.
- Display safe error messages.
- Prevent uncontrolled repeated submissions.
- Ignore stale responses.
- Support appropriate manual retry actions.
- Preserve unsaved user input after failures.
- Avoid parsing a body from HTTP 204 responses.
- Avoid exposing sensitive technical error details.

Day 5 documents these requirements only.

No HTTP client, automatic retry mechanism or
backend error handler is introduced in Day 5.


## 16. API Security and Privacy Requirements

### 16.1 Threat Model

| Threat | Required mitigation |
|--------|---------------------|
| SSRF | Strict server-side URL validation |
| Broken object authorization | Owner-scoped saved look access |
| Broken function authorization | Partner-specific access controls |
| Financial manipulation | Server-authoritative calculations |
| Duplicate submissions | Atomic idempotency enforcement |
| Resource exhaustion | Rate limits and request limits |
| Sensitive data exposure | Data minimization and safe logging |
| Injection | Strict validation and parameterized queries |
| Cross-site scripting | Safe rendering of untrusted content |

### 16.2 Retailer URL Security

The POST /api/parse-url endpoint must treat
all submitted URLs as untrusted input.

Required backend controls:

- Allow only explicitly approved retailer hosts.
- Allow only approved HTTP or HTTPS schemes.
- Prefer HTTPS for retailer connections.
- Reject URLs containing embedded credentials.
- Reject malformed and ambiguous URLs.
- Reject unsupported destination ports.
- Reject loopback and private network destinations.
- Reject link-local and reserved network destinations.
- Reject cloud metadata service destinations.
- Validate IPv4 and IPv6 destination addresses.
- Validate resolved addresses before connection.
- Prevent DNS rebinding and validation bypasses.
- Disable automatic redirects unless every
  destination is independently validated.
- Limit redirect depth and response size.
- Enforce connection and response timeouts.

Frontend URL normalization is not sufficient
to prevent server-side request forgery.

The backend must enforce these requirements
independently of frontend validation.

### 16.3 Authentication and Authorization

The backend must enforce authentication and
authorization on every protected endpoint.

Saved look requirements:

- Require authentication for all look operations.
- Derive ownership from the authenticated identity.
- Restrict retrieval to the authenticated owner.
- Restrict deletion to the authenticated owner.
- Return HTTP 404 for inaccessible look identifiers.
- Prevent cross-account data disclosure.

Partner dashboard requirements:

- Require authentication.
- Verify partner authorization.
- Restrict records to the authorized partner scope.
- Reject unauthorized users with HTTP 403.
- Prevent cross-partner record disclosure.

Authentication credentials must not appear in
application logs or API error messages.

The authentication mechanism remains subject
to Member 2 approval.

### 16.4 Browser Security

Production API communication must use HTTPS.

The backend must:

- Restrict CORS to approved frontend origins.
- Avoid wildcard origins with credentials.
- Apply appropriate security response headers.
- Enforce CSRF protection if cookie-based
  authentication is selected.
- Validate requests independently of CORS.

CORS is not an authentication or authorization
mechanism.

The frontend must treat all retailer titles,
brands, descriptions and error messages as
untrusted display data.

Untrusted content must not be rendered as raw HTML.

### 16.5 Data Minimization

Only information required for the requested
operation should be collected and transmitted.

Saved body profiles may contain personal
measurements and appearance preferences.

The backend must protect these records against
unauthorized access and disclosure.

The following must remain local during the
current integration scope:

- Raw uploaded garment photographs.
- Base64 image data.
- Uploaded avatar files.
- Local filesystem paths.

Affiliate click records must not contain
body measurements or uploaded photographs.

Data retention, account deletion and user
data removal policies require agreement before
production deployment.

### 16.6 Safe Logging

Permitted operational logging fields:

- Request identifier.
- HTTP method.
- Route template.
- HTTP response status.
- Request duration.
- Sanitized rejection reason.
- Relevant security event category.

The following must not appear in routine logs:

- Passwords.
- Authentication tokens.
- Session cookies.
- Authorization headers.
- Full pasted retailer URLs.
- Raw request bodies containing personal data.
- Body measurements.
- Uploaded photographs.
- Private customer information.
- Internal credentials.

Log entries must be sanitized to prevent
log injection.

Access to operational and security logs must
be restricted to authorized personnel.

### 16.7 Abuse Prevention

Public product parsing and click submission
endpoints must enforce appropriate rate limits.

The backend must also enforce:

- Maximum request body size.
- Maximum URL length.
- Maximum identifier length.
- Maximum pagination size.
- Bounded upstream request duration.
- Bounded response size.
- Atomic duplicate prevention.

Exact operational limits require agreement
with Member 2.

### 16.8 Financial Integrity

Product prices and commission rates must be
derived from trusted backend records.

The backend must not trust client-supplied
financial calculations.

Estimated commissions must be calculated
using agreed decimal arithmetic.

Duplicate click events must not increase
estimated revenue.

Click events do not establish completed sales
or confirmed affiliate payments.

Existing demonstration records must not be
uploaded as genuine customer activity.

### 16.9 Database and Input Security

All API inputs must be validated on the backend.

Database operations must use parameterized
queries or appropriately configured ORM methods.

Unexpected input fields must not enable
unauthorized changes to protected attributes.

Client-supplied ownership, partner identity
or financial fields must not override
server-authoritative values.

Production secrets must not be committed
to the source repository.


## 17. Security Acceptance Criteria

The following checks are required before live
frontend-backend integration is approved.

| ID | Security scenario | Expected result |
|----|-------------------|-----------------|
| SEC-01 | Unsupported retailer URL | HTTP 422 |
| SEC-02 | Private network URL | Rejected before connection |
| SEC-03 | Unsafe redirect destination | Rejected before connection |
| SEC-04 | Unauthenticated saved look access | HTTP 401 |
| SEC-05 | Another account's saved look | HTTP 404, no data disclosure |
| SEC-06 | Shopper requests partner history | HTTP 403 |
| SEC-07 | Cross-partner record access | No unauthorized records |
| SEC-08 | Duplicate click submission | One stored event |
| SEC-09 | Duplicate saved look submission | One stored look |
| SEC-10 | Changed payload with reused identifier | HTTP 409 |
| SEC-11 | Excessive request rate | HTTP 429 |
| SEC-12 | Pagination limit above 50 | HTTP 400 |
| SEC-13 | Client financial manipulation | Rejected or ignored safely |
| SEC-14 | Sensitive request data in logs | No sensitive data exposure |
| SEC-15 | Raw uploaded image in look payload | Rejected by validation |
| SEC-16 | Missing product price | Null preserved |
| SEC-17 | Successful look deletion | HTTP 204, no response body |
| SEC-18 | Concurrent duplicate submissions | Atomic deduplication |

### 17.1 Current Security Evidence

Day 5 provides:

- Documented security requirements.
- Documented authorization boundaries.
- Offline API response fixtures.
- Automated fixture structure tests.
- Documented negative response examples.
- Documented future security acceptance criteria.

### 17.2 Testing Limitations

Offline fixtures do not implement or prove:

- Actual SSRF prevention.
- Authentication enforcement.
- Object-level authorization.
- Partner-level authorization.
- Database persistence.
- Concurrent duplicate prevention.
- Production rate limiting.
- Safe production logging.
- Production transport security.

Live backend security testing must be performed
in an authorized integration or staging environment.

All live security acceptance checks remain pending.

This document must not be interpreted as a
completed penetration test or security certification.


## 18. Frontend-Backend Coordination

### 18.1 Pending Integration Decisions

| ID | Decision | Status |
|----|----------|--------|
| DEC-01 | Catalog filters and search semantics | Pending |
| DEC-02 | Pagination and cursor behaviour | Pending |
| DEC-03 | Supported retailer hostnames | Pending |
| DEC-04 | Short-link and redirect handling | Pending |
| DEC-05 | Imported product identifier persistence | Pending |
| DEC-06 | Nullable retailer product information | Pending |
| DEC-07 | Authentication and session mechanism | Pending |
| DEC-08 | Saved look ownership enforcement | Pending |
| DEC-09 | Custom measurement validation limits | Pending |
| DEC-10 | Local saved look migration | Pending |
| DEC-11 | Offline synchronization policy | Pending |
| DEC-12 | Partner authorization and record scope | Pending |
| DEC-13 | Click event deduplication scope | Pending |
| DEC-14 | Idempotency identifier retention | Pending |
| DEC-15 | Commission calculation precision | Pending |
| DEC-16 | Rate limits and request timeouts | Pending |
| DEC-17 | Error codes and retry behaviour | Pending |
| DEC-18 | Personal data retention and deletion | Pending |

These decisions must be reviewed jointly by
the frontend and backend developers.

Pending decisions must not be represented as
approved backend implementation requirements.

### 18.2 Contract Approval Register

| Approval item | Status |
|---------------|--------|
| Frontend contract preparation | Completed |
| Backend contract review | Pending |
| Joint schema agreement | Pending |
| Joint authentication agreement | Pending |
| Joint security agreement | Pending |
| Frontend release approval | Pending |
| Backend approval | Pending |
| Final contract locking | Pending |

Current contract version: 0.1.0

Current contract status: DRAFT

### 18.3 Contract Locking Procedure

Before marking the contract LOCKED:

1. Member 2 reviews the complete API specification.
2. Both members resolve outstanding decisions.
3. Agreed changes are applied to the documentation.
4. Mock fixtures are updated where necessary.
5. Automated fixture tests are executed again.
6. Both members approve the same contract version.
7. Approval evidence and the date are recorded.
8. The agreed contract version is marked LOCKED.

The contract must remain DRAFT until genuine
approval has been received from both members.

### 18.4 Change Management

After contract locking, changes to endpoints,
schemas, authentication, validation or response
semantics require coordinated review.

Documentation, mock fixtures and automated tests
must remain synchronized.

Breaking changes require explicit agreement
before either branch depends on them.


## 19. Day 5 Frontend Handover

### 19.1 Deliverables

- docs/day-05-api-contract.md
- src/mocks/day05Api.js
- src/mocks/day05Api.test.js

### 19.2 Frontend Scope

- Seven documented API operations.
- Shared product and catalog schemas.
- Parsed product schema.
- Saved look schema.
- Affiliate click tracking schema.
- Standardized error responses.
- Retry and idempotency requirements.
- Offline mock response fixtures.
- Automated fixture tests.
- Security and privacy requirements.
- Security acceptance criteria.
- Integration decision register.

### 19.3 Backend Responsibilities

Member 2 must review the proposed contract
before implementing dependent API endpoints.

Backend implementation must follow the
jointly agreed contract version.

Backend integration tests must establish
actual validation, authorization, persistence,
idempotency and security behaviour.

### 19.4 Existing Frontend Behaviour

Day 5 preserves the existing application,
including:

- Local product catalog.
- Browser-based URL parsing.
- Local saved looks.
- Local affiliate click tracking.
- Virtual fitting room.
- Responsive mobile controls.
- Accessible navigation.
- Loading and resilience features.

No live backend dependency is introduced.

### 19.5 Release Boundary

The frontend draft contract may be committed
after explicit frontend release approval.

A draft release does not constitute backend
approval or final contract locking.

No merge into main is included in this release.

