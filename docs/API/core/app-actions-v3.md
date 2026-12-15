---
title: App Actions V3
description: "Write and run JavaScript code directly on the server or client to perform automations, scheduled tasks and on-demand operations."
type: api-reference
tags: [js-api, core, app, actions]
v3_relevant: true
deprecated: false
category: automation
capabilities: [app action, server function, cloud function, automation, scheduled task, cron, on-demand task, server-side javascript, background job, action trigger, webhook handler]
---

# App Actions V3

Write and run JavaScript code directly on the server or client to perform automations, scheduled tasks, and on-demand operations. Each V3 app action is a single `execute(context)` function that runs ad hoc or on a cron schedule.

![How it works](/assets/img/app-actions.png)

## What's new in V3

- **Code-based**: Write raw JavaScript instead of configuring visual function pipelines
- **Flexible execution**: Run on server, client, or both (`any`)
- **Dependencies**: Specify Fliplet packages (e.g., `fliplet-datasources`) or external URLs
- **Scheduling**: Use cron expressions for scheduled execution
- **Triggers**: Execute on events like `manual`, `schedule`, `log`, or `analytics`

## Sample use cases

- Weekly reports on app usage via email
- Push notifications to users if users have a booking for today
- Importing RSS feeds daily and notifying users via push notifications when new items are found
- Automatically checkout all check-ins at midnight or on-demand
- Send weekly reminders for users to update their working status
- Integration with third-party tools
- Return data based on user's rights

## Data models and key concepts

1. A V3 app action consists of a unique `name`, JavaScript `code` defining an `execute(context)` function, and optional `description`, `frequency`, `timezone`, `environment`, `triggers` and `dependencies`.
2. An app action can be created as **scheduled** (when using the `frequency` parameter) or to be run **on-demand**.
3. An app action runs on the server when `environment` is set to `server` or `any`.
4. An app action runs on the client side when `environment` is set to `client` or `any`.
5. App action execution time limits depend on environment: **120 seconds** for server-side (`server`) and **30 seconds** for client-side V3 (`client`). When the limit is exceeded, the action is killed and a timeout error is returned and saved in the logs.
6. On-demand actions accept a `payload` object that is serialized to JSON and sent to the execution backend. The effective maximum payload size is constrained by the transport layer used to invoke the action (in practice, this is typically limited by the maximum URL/query-string length when the payload is sent as a URL-encoded query parameter). Keep payloads small; for larger inputs, store data elsewhere (e.g., a data source or file) and pass a reference (IDs/keys) instead.
7. The result sent from an on-demand app action is **limited to 6MB**.
8. An active app action with a `frequency` can run on schedule even before publication. Master and production copies can each have a schedule; see [Master vs production lifecycle](#master-vs-production-lifecycle). On-demand actions run the version from the same environment they are fired from (e.g., Fliplet Viewer runs the master version, live apps run the production version).
9. An action must have `active` set to `true` to be executed. Inactive actions do **not** run regardless of whether they are on-demand, scheduled, or triggered by events.
10. If a scheduled action fails, the error is logged and the execution is skipped. Scheduled actions do **not** retry on failure — they wait for the next cron tick.
11. Every **create**, **update**, and **restore** snapshots the action's configuration to a **version history**. Up to **100** versions are retained per action; older snapshots are pruned automatically. Snapshotting is best-effort and never blocks the create/update response. See [Version history](#version-history).

### Execution environments

| Environment | Description | Allowed triggers |
|-------------|-------------|------------------|
| `server`    | Executes on server via Lambda/Puppeteer | `schedule`, `log`, `manual` |
| `client`    | Executes in user's browser | `analytics`, `manual` |
| `any`       | Can execute on both server and client | All triggers |

<p class="warning">The <code>analytics</code> trigger can <strong>only</strong> run in the <code>client</code> or <code>any</code> environment. Setting it on a <code>server</code> environment returns a <code>TRIGGER_NOT_ALLOWED</code> error. The <code>schedule</code> and <code>log</code> triggers can <strong>only</strong> run in the <code>server</code> or <code>any</code> environment.</p>

### Master vs production lifecycle

Actions have two versions: **master** (development) and **production** (live).

- `create()` always creates a **master** action. Creating, updating or restoring a master with `active: true` and a `frequency` can start its schedule before publication.
- `update()` can only update the **master** action. You can **not** update a production action directly — update the master and republish.
- `publish()` copies one master action to production. The app itself must already be published.
- `unpublish()` removes the production version. The master version remains.
- `remove()` deletes the master action. If a production version exists, it is also deleted. You can **not** delete a production action directly.
- **Scheduled actions** can run from the master as well as a published copy. Publishing is not a boundary that keeps a scheduled draft from running. Inspect both copies before enabling or changing a schedule.
- **On-demand actions** (`manual` trigger) run the version from the environment they are fired from (master in Fliplet Viewer, production in live apps).
- **Log-triggered actions** run the **published (production)** version on the server.
- **Analytics-triggered actions** run the version loaded in the client (production in live apps, master in Fliplet Viewer).

## Writing action code

The `code` field must contain a valid JavaScript function named `execute` that accepts a `context` parameter:

```js
async function execute(context) {
  // Your action logic here

  return {
    // Return value (accessible when using runWithResult)
  };
}
```

**Requirements:**

| Requirement | Description |
|-------------|-------------|
| Function name | Must be `execute` |
| Async | Must be declared as `async` function |
| Parameter | Must accept `context` as the first parameter |
| Return value | Should return a value/object (available via `runWithResult`) |
| Dependencies | Code using Fliplet APIs must include corresponding dependencies |

<p class="warning">The function must be named <code>execute</code>. Any other name causes a <code>CODE_VALIDATION_FAILED</code> error. The function does <strong>not</strong> receive any parameters beyond <code>context</code> — input data is inside <code>context.payload</code> and, for <code>server</code> actions, private app settings are inside <code>context.settings</code>.</p>

<p class="warning">Do <strong>not</strong> use Handlebars <code>{% raw %}{{ }}{% endraw %}</code> syntax in action code. Handlebars expressions are not evaluated inside app actions and will cause unexpected behavior or errors. Use JavaScript template literals (<code>${}</code>) with backtick strings instead. For example: <code>{% raw %}`Hello ${context.payload.name}`{% endraw %}</code></p>

### Supported function formats

```js
// Traditional async function declaration
async function execute(context) {
  return { success: true };
}

// Arrow function with const
const execute = async (context) => {
  return { success: true };
};

// Arrow function with let
let execute = async (context) => {
  return { success: true };
};

// Async function expression
const execute = async function(context) {
  return { success: true };
};
```

### Context object

The `context` parameter is an object with exactly two properties: `payload` and `settings`.

| Property | Type | Description |
|----------|------|-------------|
| `context.payload` | Object | Input data for this run. `{}` when no data is passed. The contents differ by trigger type — see the breakdown below. |
| `context.settings` | Object | The app's private settings (top-level app settings whose key starts with `_`). Populated **only** when the action's `environment` is `server`. Always `{}` for `client` and `any` actions. See [`context.settings`](#contextsettings-server-actions-only). |

The `context` object does **not** contain any other properties — no `appId`, no `userId`, no `environment`. All input data comes through `context.payload`; `context.settings` carries configuration and credentials, never input data.

The contents of `context.payload` differ by trigger type. See the detailed breakdown below.

#### `context.payload` for `manual` trigger

Contains whatever object you pass as the second argument to `run()` or `runWithResult()`. If you do not pass a payload, `context.payload` is an empty object `{}`.

```js
// When called with:
// Fliplet.App.V3.Actions.runWithResult('confirm-booking', { entryId: 123, name: 'Nick' })

async function execute(context) {
  // context.payload is exactly: { entryId: 123, name: 'Nick' }
  const entryId = context.payload.entryId; // 123
  const name = context.payload.name;       // 'Nick'

  return { received: true };
}
```

#### `context.payload` for `schedule` trigger

An empty object `{}`. Scheduled actions do **not** receive any input data. If your scheduled action needs data, fetch it from a data source or external API inside the `execute` function.

```js
async function execute(context) {
  // context.payload is: {}
  // There is no data passed to scheduled actions — fetch what you need:
  const connection = await Fliplet.DataSources.connect(158);
  const entries = await connection.find();

  return { count: entries.length };
}
```

#### `context.payload` for `log` trigger

Contains the trigger type and the full log entry object that matched the `where` filter. The payload has this exact structure:

```js
// context.payload structure for log triggers:
{
  "trigger": "log",          // Always the string "log"
  "log": {                   // The full log entry object
    "id": 182175045,                    // Number — unique log entry ID
    "userId": 409996,                   // Number — ID of the user who caused the event
    "appId": 445423,                    // Number — ID of the app
    "organizationId": 2845,            // Number — ID of the organization
    "dataSourceId": 1735533,           // Number — ID of the data source (for data source events)
    "dataSourceEntryId": 413923630,    // Number — ID of the entry (for entry-level events)
    "appNotificationId": null,         // Number or null — notification ID if applicable
    "sessionId": 10563550,             // Number — session ID
    "requestId": "f0058980-1def-11f1-a60f-4d7c40bda5b0", // String — unique request ID
    "type": "dataSource.entry.create", // String — the log event type
    "data": {                          // Object — event-specific data
      "columns": ["Department"],
      "_userEmail": "nick@company.com"
    },
    "dataString": "{\"columns\": [\"Department\"], \"_userEmail\": \"nick@company.com\"}", // String — JSON-stringified version of data
    "createdAt": "2026-03-12T08:46:18.813Z", // String (ISO 8601)
    "updatedAt": "2026-03-12T08:46:18.813Z"  // String (ISO 8601)
  }
}
```

Example usage:

```js
async function execute(context) {
  // Access the log entry that triggered this action
  const logEntry = context.payload.log;

  // logEntry.type tells you what event occurred
  const eventType = logEntry.type; // e.g., 'dataSource.entry.create'

  // logEntry.data contains event-specific details
  const userEmail = logEntry.data._userEmail;

  // logEntry.dataSourceEntryId is the ID of the created/updated/deleted entry
  const entryId = logEntry.dataSourceEntryId;

  return { eventType: eventType, entryId: entryId };
}
```

#### `context.payload` for `analytics` trigger

Contains the analytics event that matched the `where` filter. The payload has this exact structure:

```js
// context.payload structure for analytics triggers:
{
  "createdAt": 1773305212383,    // Number — Unix timestamp in milliseconds
  "type": "analytics.pageView",  // String — the analytics event type
  "data": {                      // Object — event-specific data
    "_pageTitle": "Employee Directory",                          // String — title of the screen
    "_platform": "web",                                          // String — "web" or "native"
    "_os": "Win32",                                              // String — operating system
    "_analyticsSessionId": "f6de95cb-e69b-5dca-2114-cc3961d379b2", // String (UUID)
    "_pageId": 1908950,                                          // Number — screen ID
    "_deviceTrackingId": "3304672d-5d25-4a01-248a-03e4286f42db"  // String (UUID)
  }
}
```

<p class="warning">The analytics trigger payload does <strong>not</strong> include a <code>trigger</code> field like the log trigger does. The payload is the event object itself, not wrapped in a container.</p>

Example usage:

```js
async function execute(context) {
  // Access analytics event data directly from context.payload
  const eventType = context.payload.type;          // 'analytics.pageView'
  const screenTitle = context.payload.data._pageTitle; // 'Employee Directory'
  const screenId = context.payload.data._pageId;       // 1908950
  const platform = context.payload.data._platform;     // 'web'

  return { screenTitle: screenTitle, screenId: screenId };
}
```

#### `context.settings` (server actions only)

`context.settings` gives a server action read access to the app's private settings, so a credential such as a third-party API key is stored on the app instead of being hardcoded in the action code. See [V3 app settings convention](../v3/app-settings) for how settings are named and saved.

- **Server only.** Only actions with `environment: 'server'` receive values. `client` and `any` actions always get `context.settings = {}` — for `any` actions this applies both when they run on the server and when they run on the device.
- **Underscore keys only.** It contains every **top-level** app setting whose key starts with `_` — both `_private` and `__protected` keys. Public settings (no underscore) are not included. Nested keys starting with `_` are not special.
- **Master app values.** Values are always read from the **master** app, including when the published (production) app runs the action. There is no separate production copy of these values.
- **Fresh on every run.** Values are read from the database each time the action runs. A rotated value applies to the next run without republishing the app or the action.
- **100 KB limit.** If the app's underscore settings exceed 100 KB in total (serialized as JSON), **every** server action of that app fails with the error `Private app settings exceed the 100 KB limit for server actions` until the settings are reduced.
- **Read defensively.** Start with `const settings = context.settings || {};` and handle a missing value — the setting may not be configured yet.

<p class="warning"><strong>Never let a setting value leave the action.</strong> Never return it, never log it (<code>console.*</code>), never put it in a thrown or returned error message, and never put it in a URL or query string — send it in a request header or body instead. The caller of <code>runWithResult()</code> can receive return values and errors even when an <a href="#control-what-the-audit-log-stores">audit policy</a> protects the stored log. Console output and fetch or XHR URLs can appear in server runner logs. A provider that only accepts its key in the URL query string must be called with <a href="#flipletappv3actionsrequest-server-actions-only"><code>Fliplet.App.V3.Actions.request()</code></a>, which keeps the request out of the runner logs.</p>

<p class="warning">Call third-party provider APIs from a server action with <a href="#flipletappv3actionsrequest-server-actions-only"><code>Fliplet.App.V3.Actions.request()</code></a>, not <code>fetch</code>. Both reach the provider, but only <code>request()</code> refuses private network addresses, caps the timeout, response size and redirects, and keeps the URL, headers and body out of the server runner logs. The URL of every <code>fetch</code> is captured in those logs.</p>

A credential reaches `context.settings` from one of two sources:

- **Fliplet AI Builder secure panel field.** A panel field of type `secure` with a `secure` destination is saved by Studio as the app setting `_aiartifact_<settingKey>` and read as `context.settings._aiartifact_<settingKey>`. For example, `settingKey: 'mailApiKey'` is read as `context.settings._aiartifact_mailApiKey`. The setting holds the value the user entered in the field. These are `_` (private) keys: Studio editors of the app can read them over the API. Use a simple alphanumeric `settingKey`: Studio replaces every character outside `a-zA-Z0-9_.-` with `_`, so a key containing a space, `@` or `/` is stored under a different name, and a key containing `-` or `.` needs bracket access, for example `settings['_aiartifact_mail-api-key']`.
- **Setting written through the REST API.** A developer saving app settings with `POST /v1/apps/:id/settings` (keys flat in the body) can use any `_` (private) key, or a `__` (protected) key such as `__mailProvider`. See [Saving settings](../v3/app-settings#saving-settings).

Protected (`__`) keys are write-only over HTTP: nobody can read them back, not Studio editors and not API tokens. They are read the same way, for example `const apiKey = (settings.__mailProvider || {}).apiKey;`.

Example: read a credential, send it in a request header with `Fliplet.App.V3.Actions.request()`, return early when it is not configured, and return nothing that contains the value.

```js
// Action environment must be 'server'. No dependencies required.
// App setting used (saved on the master app by an AI Builder secure panel
// field with settingKey 'mailApiKey'): _aiartifact_mailApiKey = '...'
async function execute(context) {
  const settings = context.settings || {};
  const apiKey = settings._aiartifact_mailApiKey;

  if (!apiKey) {
    // Not configured (or the action is not a server action): stop here
    return { sent: false, error: 'MAIL_PROVIDER_NOT_CONFIGURED' };
  }

  let response;

  try {
    // The server runner makes this request and keeps it out of its logs
    response = await Fliplet.App.V3.Actions.request({
      url: 'https://api.example.com/v1/messages',
      method: 'POST',
      headers: {
        // Credentials go in a header (or the body)
        Authorization: `Bearer ${apiKey}`
      },
      // An object body is sent as JSON
      body: {
        to: context.payload.email,
        subject: 'Your booking is confirmed'
      }
    });
  } catch (error) {
    // Timeout, network failure or refused destination. Return a fixed
    // code — do not rethrow, log or return anything built from the
    // request or the settings. error.code is safe to return.
    return { sent: false, error: 'MAIL_PROVIDER_REQUEST_FAILED', code: error.code };
  }

  if (response.status < 200 || response.status >= 300) {
    return { sent: false, error: 'MAIL_PROVIDER_REJECTED', status: response.status };
  }

  return { sent: true };
}
```

#### `Fliplet.App.V3.Actions.request()` (server actions only)

`Fliplet.App.V3.Actions.request()` makes an HTTPS request from the server runner instead of from the headless browser the action runs in. Unlike `fetch`, it refuses private network addresses, enforces timeout, size and redirect limits, and is never written to the runner logs. The request leaves from the same static IP address as every other server action request, so provider keys restricted to an allow-listed IP keep working.

```js
const response = await Fliplet.App.V3.Actions.request({
  url: 'https://api.example.com/v1/lists',  // String — required, https only
  method: 'GET',                            // String — GET (default), HEAD, POST, PUT, PATCH or DELETE
  headers: { Authorization: 'Bearer ...' }, // Object — optional
  body: { name: 'Newsletter' },             // String or Object — optional; an object is sent as JSON
  timeoutMs: 30000                          // Number — optional; default 30000, maximum 50000
});

// response structure:
{
  "status": 200,                                     // Number — HTTP status code
  "headers": { "content-type": "application/json" }, // Object — response headers, lower-case names
  "body": "{\"lists\":[]}"                            // String — response body as text
}
```

- **Server only.** It works only in actions with `environment: 'server'`. In a `client` action, or an `any` action — on the device or run on the server — it rejects immediately with the code `UNAVAILABLE`.
- **Any HTTP status resolves.** A `404` or `500` from the provider resolves with that `status`; check it yourself. The promise rejects only when no response was received.
- **The body is text.** Use `JSON.parse(response.body)` for a JSON response. The body is always decoded as UTF-8, so binary responses and responses in another character encoding are not supported. A response compressed with gzip, deflate or Brotli is decompressed for you.
- **HTTPS only, public destinations only.** Private, loopback and link-local addresses are refused, including when a public hostname resolves or redirects to one.
- **Limits.** 30 seconds by default (50 at most) for the whole request including redirects, 5 MB for the response body (after decompression) and for the request body, and 5 redirects.
- **Redirects to another host drop every request header**, so a credential is never forwarded to a host you did not name. Call the final URL directly if the provider needs the header there.
- **A redirect that would resend the request body to another host is not followed.** This applies to a `307` or `308` redirect of a request that has a `body`. The request resolves with that `3xx` status and its `location` header, and nothing is sent to the new host.
- **Not logged.** The URL, headers and body are never written to the runner logs. This is the only request that may carry a key in the URL query string.

A failed request rejects with an `Error` that has a `code`:

| `code` | Meaning |
|---|---|
| `UNAVAILABLE` | Not running as a server action |
| `INVALID_REQUEST` | Missing or malformed `url`, unsupported `method`, or request body over 5 MB |
| `INSECURE_URL` | The URL, or a redirect, is not `https` |
| `BLOCKED_ADDRESS` | The destination is a private, loopback or link-local address |
| `TIMEOUT` | No complete response within `timeoutMs` |
| `TOO_LARGE` | Response body over 5 MB |
| `TOO_MANY_REDIRECTS` | More than 5 redirects |
| `NETWORK_ERROR` | DNS, connection or TLS failure |

The error `message` never contains the URL, headers or body, so `error.code` and `error.message` are safe to return.

### Data source access during server execution

During server execution, ordinary `Fliplet.DataSources` record reads and writes use the action's platform-provided task credentials and bypass Data Source access rules. A data source can therefore grant app users only `select` while a server action writes its cached records. Other API permission checks and request validation still apply. Client-side action execution does not receive task credentials.

A fresh caller session read is separate from these data operations; it does not make them obey the caller's access rules. Restricted on-demand operations still need [caller and ownership checks](#authorize-callers-before-accessing-private-data), with fixed or validated target data sources and records. Values in `context.payload`, including a claimed scheduled flag, do not establish that permission.

### Example: simple action

```js
async function execute(context) {
  return { message: 'Hello World', timestamp: Date.now() };
}
```

### Example: action with data source

This example reads records intended to be public. Private reads and restricted writes require the [caller checks](#authorize-callers-before-accessing-private-data) described below.

```js
async function execute(context) {
  // context.payload.filters is passed by the caller via run() or runWithResult()
  const connection = await Fliplet.DataSources.connect(158);
  const result = await connection.find({
    where: context.payload.filters
  });

  return {
    success: true,
    count: result.length,
    result: result
  };
}
// Requires dependency: fliplet-datasources
```

### Example: send an email

```js
async function execute(context) {
  var recipientEmail = 'nick@company.com'; // replace with your recipient email
  var recipientName = 'Nick';              // replace with your recipient name

  await Fliplet.Communicate.sendEmail({
    to: [{ email: recipientEmail, name: recipientName, type: 'to' }],
    subject: 'Your booking is confirmed',
    from_name: 'Booking System',
    html: '<h1>Booking Confirmed</h1><p>Hi ' + recipientName + ', your booking has been confirmed.</p>'
  });

  return { success: true, sentTo: recipientEmail };
}
// Requires dependency: fliplet-communicate
```

### Example: send a push notification

```js
async function execute(context) {
  // Send a push notification to all subscribed users
  var notification = await Fliplet.Notifications.insert({
    status: 'published',
    data: {
      title: 'Daily Update',
      message: 'Your daily report is ready to view.',
      navigate: { action: 'screen', page: 54321 } // replace 54321 with your screen ID
    },
    pushNotification: {
      payload: {
        title: 'Daily Update',
        body: 'Your daily report is ready to view.'
      }
    }
  });

  return { success: true, notificationId: notification.id };
}
// Requires dependency: fliplet-notifications
```

## Authorize callers before accessing private data

A server action keeps provider credentials off the device; it does not automatically restrict who can receive the action's result. Decide which operations are public and which require an app user. Reading public information need not require login. Reading private account data or performing restricted writes requires an authorization check inside the action before the operation. A hidden button or a protected screen is not that check.

For an on-demand action using Data Source login, include `fliplet-session` in `dependencies`. Read the calling session with `Fliplet.Session.run({ url: 'v1/session', cache: false })` and inspect `response.session.entries.dataSource`. Check its `dataSourceId` against the intended login Data Source and require its `id` (the authenticated entry ID). A session existing, or an email matching a row, is not sufficient. Do not accept caller identity or permission claims from `context.payload` or session `client` fields.

```js
// Action environment: 'server'; dependencies: ['fliplet-session'].
// Replace 123 with the app's intended login Data Source ID.
async function execute(context) {
  try {
    const response = await Fliplet.Session.run({ url: 'v1/session', cache: false });
    const session = response && response.session;
    const entry = session && session.entries && session.entries.dataSource;

    if (!entry || entry.dataSourceId !== 123 || !entry.id) {
      return { success: false, error: 'Access denied' };
    }

    // Identity check only. Apply the operation's account/ownership policy
    // before adding a private provider request or data operation here.
    return { success: true, identityVerified: true };
  } catch (error) {
    return { success: false, error: 'Unable to verify access' };
  }
}
```

This fresh read rejects request failures instead of returning a stored session; see [fresh session reads](../fliplet-session#read-the-session-without-a-stored-session-fallback). It establishes the authenticated entry, not necessarily its current permissions. If access depends on current account status, role or record ownership, read the authoritative records and apply that policy before the restricted operation. Session entry data can reflect an earlier login; do not treat a snapshot as proof that an account is still active. Add `fliplet-datasources` when using `Fliplet.DataSources` for those checks.

Scheduled actions have no interactive caller, but a run can carry the stored session of the user who enabled the schedule, including a session that later expires. Give a scheduled service operation its own explicit permitted resources and operations rather than depending on that session. Never interpret a missing on-demand caller as permission to run the scheduled path.

Keep caller authorization separate from the provider credential: a valid API key does not establish the caller's access.

Verify both permitted and denied calls: the intended user succeeds, while signed-out users, a login from another Data Source, forged payload identity and failed session reads make no provider request or restricted data operation. Verify current-account or ownership restrictions separately when the app requires them.

## Dependencies

If your action code uses Fliplet APIs, you must include the corresponding package in the `dependencies` array. Dependencies can be Fliplet package names or external URLs.

```js
dependencies: [
  'fliplet-datasources',
  'fliplet-media',
  'https://cdnjs.cloudflare.com/ajax/libs/moment.js/2.30.1/moment.min.js'
]
```

<p class="warning">When your code uses any Fliplet API (e.g., <code>Fliplet.DataSources</code>), the corresponding package <strong>must</strong> be listed in the <code>dependencies</code> array. Omitting a required dependency causes a <code>CODE_VALIDATION_FAILED</code> error. The system does <strong>not</strong> auto-detect dependencies from your code.</p>

### Common Fliplet packages

| Package | Required when using | Description | API Reference |
|---------|---------------------|-------------|---------------|
| `fliplet-session` | `Fliplet.Session` | Session API — read the calling session | [Session JS API](../fliplet-session) |
| `fliplet-datasources` | `Fliplet.DataSources` | Data Sources API — connect, find, insert, update, remove entries | [Data Sources JS API](https://developers.fliplet.com/API/fliplet-datasources.html) |
| `fliplet-media` | `Fliplet.Media` | Media API — upload, retrieve, and manage media files | [Media JS API](https://developers.fliplet.com/API/fliplet-media.html) |
| `fliplet-communicate` | `Fliplet.Communicate` | Communication API — send emails, push notifications, SMS | [Communicate JS API](https://developers.fliplet.com/API/fliplet-communicate.html) |
| `fliplet-barcode` | `Fliplet.Barcode` | Barcode API — generate and scan barcodes | [Barcode JS API](https://developers.fliplet.com/API/fliplet-barcode.html) |
| `fliplet-audio` | `Fliplet.Audio` | Audio API — record and play audio | [Audio JS API](https://developers.fliplet.com/API/fliplet-audio.html) |
| `fliplet-csv` | `Fliplet.CSV` | CSV API — parse and generate CSV data | [CSV JS API](https://developers.fliplet.com/API/fliplet-csv.html) |
| `fliplet-encryption` | `Fliplet.Encryption` | Encryption API — encrypt and decrypt data | [Encryption JS API](https://developers.fliplet.com/API/fliplet-encryption.html) |
| `fliplet-notifications` | `Fliplet.Notifications` | Notifications API — manage and send push notifications | [Notifications JS API](https://developers.fliplet.com/API/fliplet-notifications.html) |

### Quick reference: key method signatures

**`fliplet-datasources`** — [Full API reference](https://developers.fliplet.com/API/fliplet-datasources.html)

```js
var connection = await Fliplet.DataSources.connect(dataSourceId);
var connection = await Fliplet.DataSources.connectByName("DataSourceName");
var records = await connection.find({ where: { Column: 'value' } });
var record = await connection.findById(entryId);
var record = await connection.findOne({ where: { Column: 'value' } });
await connection.insert({ Column: 'value', Column2: 'value2' });
await connection.update(entryId, { Column: 'newValue' });
await connection.removeById(entryId);
await connection.commit({ entries: arrayOfObjects }); // bulk replace all entries
```

**`fliplet-communicate`** — [Full API reference](https://developers.fliplet.com/API/fliplet-communicate.html)

```js
// Send email
await Fliplet.Communicate.sendEmail({
  to: [{ email: 'user@example.com', name: 'User', type: 'to' }],
  subject: 'Subject line',
  from_name: 'Sender Name',
  html: '<p>Email body HTML</p>'
});

// Send SMS
await Fliplet.Communicate.sendSMS({
  data: { to: '+123456789', body: 'Message text' }
});

// Send push notification (only app publishers/editors can send)
await Fliplet.Communicate.sendPushNotification(appId, {
  title: 'Notification title',
  body: 'Notification message',
  sandbox: false // true = only Fliplet Viewer users (testing)
});
```

**`fliplet-notifications`** — [Full API reference](https://developers.fliplet.com/API/fliplet-notifications.html)

```js
// Send a push notification to all users subscribed to the app
var notification = await Fliplet.Notifications.insert({
  status: 'published',
  data: {
    title: 'Booking Reminder',
    message: 'You have a booking scheduled for today.',
    navigate: { action: 'screen', page: 54321 } // replace 54321 with your screen ID
  },
  pushNotification: {
    payload: {
      title: 'Booking Reminder',
      body: 'You have a booking scheduled for today.'
    }
  }
});
// notification — the created notification object
```

**`fliplet-media`** — [Full API reference](https://developers.fliplet.com/API/fliplet-media.html)

```js
var response = await Fliplet.Media.Folders.get({ folderId: folderId });
// response.files, response.folders
await Fliplet.Media.Files.upload({ folderId: folderId, file: fileBlob });
```

### Dependency auto-selection rule

When writing action code, **match each `Fliplet.*` namespace used in the `execute` function to its corresponding package** and include it in the `dependencies` array:

- Code uses `Fliplet.Session` → add `fliplet-session`
- Code uses `Fliplet.DataSources` → add `fliplet-datasources`
- Code uses `Fliplet.Communicate` → add `fliplet-communicate`
- Code uses `Fliplet.Media` → add `fliplet-media`
- Code uses `Fliplet.Barcode` → add `fliplet-barcode`
- Code uses `Fliplet.Audio` → add `fliplet-audio`
- Code uses `Fliplet.CSV` → add `fliplet-csv`
- Code uses `Fliplet.Encryption` → add `fliplet-encryption`
- Code uses `Fliplet.Notifications` → add `fliplet-notifications`

If the code uses multiple Fliplet APIs, include all corresponding packages. For example, code that reads from a data source and sends an email needs both `fliplet-datasources` and `fliplet-communicate`.

For external libraries, you can use any URL from the [Fliplet approved libraries](https://developers.fliplet.com/Fliplet-approved-libraries#fliplet-approved-libraries) list in the `dependencies` array.

## Action triggers

An action can be triggered by a system event or manually. Configure triggers using the `triggers` property, which accepts an array of trigger configuration objects.

### Trigger object structure

Each trigger in the `triggers` array is an object with these properties:

| Property | Type | Required | Description |
|----------|------|----------|-------------|
| `trigger` | String | Yes | One of: `manual`, `schedule`, `log`, `analytics` |
| `where` | Object | Required for `log` and `analytics`. Not used for `manual` or `schedule`. | Filter object specifying which events should trigger the action |

### Trigger types

| Trigger | Allowed environments | Description |
|---------|---------------------|-------------|
| `manual` | `server`, `client`, `any` | Triggered programmatically via `run()` or `runWithResult()` |
| `schedule` | `server`, `any` | Triggered automatically by the cron schedule defined in `frequency`. Does **not** work with `client` environment. |
| `log` | `server`, `any` | Triggered automatically when an app log event matches the `where` filter. Does **not** work with `client` environment. |
| `analytics` | `client`, `any` | Triggered automatically in the user's browser when an analytics event matches the `where` filter. Does **not** work with `server` environment. |

### `manual` trigger

The `manual` trigger has no `where` clause. Direct calls to `run()` or `runWithResult()` do not require this trigger.

Trigger configuration does not authorize callers. Removing `manual`, or using an empty `triggers` array, does not prevent direct invocation. For restricted operations, [authorize callers inside the server action](#authorize-callers-before-accessing-private-data).

```js
triggers: [{ trigger: 'manual' }]
```

### `schedule` trigger

The `schedule` trigger has no `where` clause. It fires according to the cron expression in `frequency`. The `frequency` and `timezone` parameters must be set on the action itself (not inside the trigger object).

```js
triggers: [{ trigger: 'schedule' }]
// Also requires: frequency: '0 8 * * 1', timezone: 'Europe/London'
```

### `log` trigger

The `log` trigger fires when an app log event matches the `where` filter. The `where` object supports these fields:

| Field | Type | Description |
|-------|------|-------------|
| `type` | String | The log event type to match (see full list below) |
| `dataSourceId` | Number | Filter to logs for a specific data source (applicable to `dataSource.*` event types) |

```js
triggers: [
  {
    trigger: 'log',
    where: {
      type: 'dataSource.entry.create',
      dataSourceId: 177
    }
  }
]
```

<p class="warning">Log-triggered actions are scoped to the <code>appId</code> of the app that owns the action. The action only fires for log events that belong to the same app. It does <strong>not</strong> receive log events from other apps in the organization, even if the <code>where</code> filter matches.</p>

#### Available log event types

The full list of log event types is documented at [Organization audit log types](https://developers.fliplet.com/Organization-audit-log-types.html#logs-from-fliplet-apps).

**Communication events:**

| Type | Description |
|------|-------------|
| `sms.2fa` | An SMS was sent because of 2FA login |
| `sms.communicate` | An SMS was sent via JS APIs |
| `sms.dataSourceHook` | An SMS was sent from a data source hook |
| `sms.validate` | An SMS was sent because of a data source login |
| `email.communicate` | An email was sent via Communicate JS APIs |
| `email.delivered` | An email was delivered to the target recipient |
| `email.delayed` | An email was delayed and could not be delivered yet |
| `email.bounced` | An email was bounced back and could not be delivered |
| `email.complaint` | A complaint was received when attempting to deliver the email |
| `email.rejected` | An email was not delivered due to the recipient server rejecting it |
| `email.dataSourceHook` | An email was sent from a data source hook |
| `email.validate` | An email was sent because of a data source login |

**App analytics events:**

| Type | Description |
|------|-------------|
| `app.analytics.event` | Analytics event logged from app |
| `app.analytics.pageView` | Screen view logged from app |
| `app.update` | An app user is checking for published app updates |
| `app.view` | Screen viewed from web app |

**Data source events:**

| Type | Description |
|------|-------------|
| `dataSource.entry.create` | A data source entry was created |
| `dataSource.entry.update` | A data source entry was updated |
| `dataSource.entry.delete` | A data source entry was deleted |
| `dataSource.event` | A custom event on a data source (unused) |
| `dataSource.import` | A data source was overwritten via the import JS API |

**Media events:**

| Type | Description |
|------|-------------|
| `mediaFile.create` | A media file was created (uploaded) |

**Session events:**

| Type | Description |
|------|-------------|
| `session.locale.updated` | The current user switched language settings to a new locale |

**AI service events:**

| Type | Description |
|------|-------------|
| `ai.completions` | AI text completion or chat completion was requested |
| `ai.image` | AI image generation was requested |
| `ai.audio` | AI audio transcription was requested |
| `ai.embeddings` | AI text embeddings were created |

### `analytics` trigger

The `analytics` trigger fires on the client side when an analytics event matches the `where` filter. The `where` object supports these fields:

| Field | Type | Description |
|-------|------|-------------|
| `type` | String | The analytics event type to match (see table below) |
| `data` | Object | Optional sub-filter on the event data fields (e.g., `{ _pageId: 77 }`) |

```js
triggers: [
  {
    trigger: 'analytics',
    where: {
      type: 'analytics.pageView',
      data: {
        _pageId: 9535
      }
    }
  }
]
```

To trigger on **all** screen views (not filtered to a specific screen), omit the `data` field:

```js
triggers: [
  {
    trigger: 'analytics',
    where: {
      type: 'analytics.pageView'
    }
  }
]
```

#### Available analytics event types

| Type | Description |
|------|-------------|
| `analytics.pageView` | A screen was viewed in the app |
| `analytics.event` | A custom analytics event tracked via `Fliplet.App.Analytics.event()` |

#### Analytics `data` fields for `analytics.pageView`

| Field | Type | Description |
|-------|------|-------------|
| `_pageTitle` | String | Title of the screen that was viewed |
| `_platform` | String | Platform: `"web"` or `"native"` |
| `_os` | String | Operating system (e.g., `"Win32"`, `"MacIntel"`) |
| `_analyticsSessionId` | String (UUID) | Unique session ID for analytics tracking |
| `_pageId` | Number | ID of the screen that was viewed |
| `_deviceTrackingId` | String (UUID) | Unique device tracking identifier |

### Multiple triggers on one action

An action can have multiple triggers. For example, an action that can be triggered both manually and by analytics events:

```js
triggers: [
  {
    trigger: 'manual'
  },
  {
    trigger: 'analytics',
    where: {
      type: 'analytics.pageView',
      data: {
        _pageId: 9535
      }
    }
  }
]
```

## Create an action

Use `Fliplet.App.V3.Actions.create()` to create a V3 action. This always creates a **master** (development) version. To make it available in production/live apps, use `publish()` after the app has been published. This does not prevent a master action from running on schedule.

### Parameters

| Parameter | Type | Required | Default | Description |
|-----------|------|----------|---------|-------------|
| `name` | String | Yes | — | Unique name for the action. Only letters, numbers, dashes and underscores. Max 255 characters. Example: `send-weekly-report` |
| `code` | String | Yes | — | JavaScript code defining an `async function execute(context)` function |
| `description` | String | No | `null` | Free-text description of the action's purpose. Max 1000 characters. Use this for clarity and management of actions in the UI and API responses. |
| `active` | Boolean | No | `false` | Whether the action is enabled. Must be `true` for the action to execute |
| `environment` | String | No | `"server"` | Execution environment: `"server"`, `"client"`, or `"any"` |
| `triggers` | Array | No | `[]` | Array of trigger configuration objects |
| `dependencies` | Array | No | `[]` | Array of Fliplet package names (strings) or external URLs (strings) |
| `frequency` | String | No | `null` | Cron expression for scheduled execution (e.g., `"0 5 * * *"`) |
| `timezone` | String | No | `null` | IANA timezone name (e.g., `"America/New_York"`). See [full list](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones) |
| `auditPolicy` | Object | No | — | Controls which payload and result values go into audit logs for server runs. See [Control what the audit log stores](#control-what-the-audit-log-stores). |

### Return value

Returns a Promise that resolves to the created **action object** directly (not wrapped in `{ action }`). See [Action object structure](#action-object-structure) for the full shape.

### Frequency (cron expression)

```
  ┌───────────── minute (0 - 59)
  │ ┌───────────── hour (0 - 23)
  │ │ ┌───────────── day of the month (1 - 31)
  │ │ │ ┌───────────── month (1 - 12)
  │ │ │ │ ┌───────────── day of the week (0 - 6) (Sunday to Saturday)
  │ │ │ │ │
  │ │ │ │ │
  │ │ │ │ │
  * * * * *
```

| Frequency         | Description                                                                                            |
|-------------------|--------------------------------------------------------------------------------------------------------|
| `1 0 * * *`       | Run at one minute past midnight (00:01) every day                                                      |
| `0 * * * *`       | Run once an hour at the beginning of the hour                                                          |
| `0 0 1 * *`       | Run once a month at midnight of the first day of the month                                             |
| `0 0 * * 0`       | Run once a week at midnight on Sunday morning                                                          |
| `45 23 * * 6`     | Run at 23:45 (11:45PM) every Saturday                                                                  |
| `*/5 1 * * *`     | Run every 5th minute of every first hour (i.e., 01:00, 01:05, 01:10, up until 01:55)                   |
| `0 0 1 1 *`       | Run once a year at midnight of 1 January                                                               |

<p class="warning">Running every minute (<code>* * * * *</code>) is not allowed and returns a <code>FREQUENCY_TOO_FREQUENT</code> error.</p>

<p class="info">The timezone for the frequency is defined via the <code>timezone</code> parameter using the <a href="https://en.wikipedia.org/wiki/List_of_tz_database_time_zones" target="_blank">full IANA timezone name</a>, e.g., "Europe/Dublin". If no timezone is specified, the server default is used.</p>

Example timezones:

- `America/Los_Angeles`
- `America/New_York`
- `Europe/Dublin`
- `Europe/London`
- `Europe/Rome`

<p class="warning">The <code>active</code> parameter defaults to <code>false</code>. You <strong>must</strong> set <code>active: true</code> when creating an action, otherwise the action will not execute on any trigger (manual, schedule, log, or analytics).</p>

### Create a scheduled action

Configure a scheduled action with `active: true`, `frequency` (cron expression), `triggers: [{ trigger: 'schedule' }]` and `environment` set to `"server"` or `"any"`. Creating this active master can start its schedule immediately; publication is not required. Use `active: false` while preparing it, and enable it only when its scheduled effects are authorized. Check any published copy too, because it has separate schedule configuration.

```js
var result = await Fliplet.App.V3.Actions.create({
  name: 'send-monday-weekly-reminder',
  code: `async function execute(context) {
    // context.payload is {} for scheduled actions — no data is passed
    const connection = await Fliplet.DataSources.connect(158);
    const entries = await connection.find();

    // Send reminder to each entry...

    return { success: true, count: entries.length };
  }`,
  active: true,
  environment: 'server',
  frequency: '0 8 * * 1',   // Every Monday at 8:00 AM
  timezone: 'Europe/Rome',
  triggers: [{ trigger: 'schedule' }],
  dependencies: ['fliplet-datasources']
});

// result — the created action object (returned directly, not wrapped)
// result.id — use this ID to publish, update, or delete the action

// This active master can now run on schedule, even before publication.
// To create or update a production copy in an already-published app:
// await Fliplet.App.V3.Actions.publish(result.id);
// Inspect both copies to avoid unintended repeated work.
```

### Create an on-demand (manual) action

The example includes a `manual` trigger, but direct invocation does not require it. See [the manual trigger and caller authorization](#manual-trigger).

```js
var result = await Fliplet.App.V3.Actions.create({
  name: 'confirm-booking',
  description: 'Marks a booking as confirmed and notifies the customer',
  code: `async function execute(context) {
    // context.payload contains whatever was passed to run() or runWithResult()
    // e.g., { entryId: 123, name: 'Nick' }
    const connection = await Fliplet.DataSources.connect(158);
    await connection.update(context.payload.entryId, {
      Status: 'Confirmed',
      ConfirmedBy: context.payload.name
    });

    return { success: true };
  }`,
  active: true,
  environment: 'server',
  triggers: [{ trigger: 'manual' }],
  dependencies: ['fliplet-datasources']
});

// result — the created action object (returned directly, not wrapped)
// result.id — use this ID to run, publish, update, or delete
```

The `description` parameter is optional — actions can be created without it, in which case `description` is `null` on the returned action object.

### Create an action with a log trigger

<p class="warning">The <code>log</code> trigger can only run in the <code>server</code> or <code>any</code> environment. Setting it on a <code>client</code> environment returns a <code>TRIGGER_NOT_ALLOWED</code> error.</p>

A log-triggered action fires automatically when an app log event matches the `where` filter. The full log entry is available in `context.payload.log`.

```js
var result = await Fliplet.App.V3.Actions.create({
  name: 'notify-on-new-entry',
  code: `async function execute(context) {
    // context.payload.trigger is always "log"
    // context.payload.log contains the full log entry
    var logEntry = context.payload.log;
    var entryId = logEntry.dataSourceEntryId; // ID of the created entry
    var userEmail = logEntry.data._userEmail;  // Email of the user who created it

    // Example: send a notification or update another data source
    var connection = await Fliplet.DataSources.connect(200);
    await connection.insert({
      Event: 'New entry created',
      EntryId: entryId,
      CreatedBy: userEmail,
      SourceDataSourceId: logEntry.dataSourceId,
      Timestamp: logEntry.createdAt
    });

    return { success: true, entryId: entryId };
  }`,
  active: true,
  environment: 'server',
  triggers: [
    {
      trigger: 'log',
      where: {
        type: 'dataSource.entry.create',
        dataSourceId: 177
      }
    }
  ],
  dependencies: ['fliplet-datasources']
});

// result — the created action object (returned directly, not wrapped)
// The action fires when a new entry is created in data source 177
// IMPORTANT: You must publish the action for the log trigger to be active in production
```

### Create a client-side action with analytics trigger

<p class="warning">The <code>analytics</code> trigger can only run in the <code>client</code> or <code>any</code> environment. Setting it on a <code>server</code> environment returns a <code>TRIGGER_NOT_ALLOWED</code> error.</p>

An analytics-triggered action fires automatically in the user's browser when an analytics event matches the `where` filter. The analytics event data is available directly in `context.payload` (not wrapped in a sub-object).

```js
var result = await Fliplet.App.V3.Actions.create({
  name: 'track-employee-directory-visit',
  code: `async function execute(context) {
    // context.payload contains the analytics event directly:
    // { createdAt: 1773305212383, type: 'analytics.pageView', data: { ... } }
    var screenTitle = context.payload.data._pageTitle;  // 'Employee Directory'
    var screenId = context.payload.data._pageId;        // 1908950
    var platform = context.payload.data._platform;      // 'web' or 'native'

    console.log('Screen visited:', screenTitle, 'on', platform);

    return { tracked: true, screenId: screenId };
  }`,
  active: true,
  environment: 'client',
  triggers: [
    {
      trigger: 'analytics',
      where: {
        type: 'analytics.pageView',
        data: {
          _pageId: 77
        }
      }
    }
  ]
});

// result — the created action object (returned directly, not wrapped)
// The action fires in the user's browser when screen 77 is visited
```

## Run an on-demand action

Use `run()` (without the action's return value) or `runWithResult()` (with the return value) to invoke an action directly. Pass the action `name` (String) or `id` (Number) as the first parameter.

The action must have `active: true`. A `manual` trigger is not required, including when `triggers` is empty. App access, the action's execution environment and any authorization checks inside the action still apply. See [the manual trigger and caller authorization](#manual-trigger).

### `run(nameOrId, payload)` — run without a result

Runs the action without returning the value of `execute()`. Server execution is queued; client execution is awaited. An `any` action follows the behavior of the environment where it runs.

- **Parameters:**
  - `nameOrId` (String or Number) — The action name or numeric ID
  - `payload` (Optional Object) — Data to pass as `context.payload`.
- **Returns:** A Promise that resolves after the server accepts the queued execution, or after client execution completes. It does not return the value of `execute()`.

```js
// Run without payload
await Fliplet.App.V3.Actions.run('confirm-booking');

// Run with payload
await Fliplet.App.V3.Actions.run('confirm-booking', {
  entryId: 123,
  name: 'Nick'
});
// Server: execution has been queued. Client: execution has completed.
// No result is returned — use runWithResult() if you need the return value
```

### `runWithResult(nameOrId, payload)` — wait for result

Executes the action and waits for it to complete. The result shape depends on where it runs.

- **Parameters:**
  - `nameOrId` (String or Number) — The action name or numeric ID
  - `payload` (Optional Object) — Data to pass as `context.payload`.
- **Returns:** A Promise resolving to the result described below. Server results are limited to 6MB.

| Execution | Resolved value |
|-----------|----------------|
| Server | A result object: `{ success: true, data: <execute() return value> }` on success. Read the action's value from `result.data`, including `false`, `0`, `null`, and an empty string. |
| Client | The value returned by `execute()` directly. A thrown error rejects the Promise. |
| `any` | Uses the client behavior when the action is bundled locally; otherwise it runs on the server and uses the server result object. |

Server execution failures can resolve with `{ success: false, error: { message: "..." } }`; they do not necessarily reject the Promise. Returning `{ success: false, error: "..." }` from the action can also produce a failed server result, with the returned value retained in `data`. Check `result.success` before using `result.data`, and handle any application-specific outcome within that value. Request failures, such as an HTTP or network error, can reject the Promise and need a `catch` handler.

```js
// confirm-booking is configured with environment: 'server'.
// Its execute() function returns { bookingId: 123, confirmed: true }.
try {
  var result = await Fliplet.App.V3.Actions.runWithResult('confirm-booking', {
    entryId: 123,
    name: 'Nick'
  });

  if (!result || result.success !== true) {
    throw new Error('The booking action failed.');
  }

  var booking = result.data;
  if (booking.confirmed) {
    // Booking confirmed; booking.bookingId is 123.
  }
} catch (error) {
  // Show a failure state. Do not automatically retry a potentially completed write.
}

// calculate-total is bundled locally with environment: 'client' or 'any'.
// Its execute() function returns a number, so no .data access is needed.
var total = await Fliplet.App.V3.Actions.runWithResult('calculate-total', {
  quantity: 2
});
```

Choose the result handling for the action's execution environment. Do not use `result.data || result`: it loses valid falsy values and can mistake a client action's own `data` property for a server wrapper. An action ID can be used instead of its name in either example.

<p class="quote">Rate limiting: the run action endpoint is limited to <strong>30 requests per minute</strong>. Contact the Fliplet team for more details.</p>

<p class="quote">Payload size limit: the input payload is serialized to JSON and sent to the execution backend. The effective maximum size is constrained by the transport/infrastructure (commonly the maximum URL/query-string length if the payload is passed as a URL-encoded query parameter). Keep payloads small and pass references (IDs/keys) for large inputs.
The result is limited to <strong>6MB</strong>.</p>

## Get the list of app actions

Use `Fliplet.App.V3.Actions.get()` to fetch V3 app actions.

### Parameters

| Parameter | Type | Required | Default | Description |
|-----------|------|----------|---------|-------------|
| `limit` | Number | No | 50 | Maximum number of actions to return |
| `offset` | Number | No | 0 | Number of actions to skip (for pagination) |

### Return value

Returns a Promise resolving to:

| Property | Type | Description |
|----------|------|-------------|
| `actions` | Array | Action objects without saved audit policies. Use `getById()` to read the development policy. |
| `pagination` | Object | Pagination metadata |
| `pagination.total` | Number | Total number of actions |
| `pagination.hasMore` | Boolean | Whether more actions exist beyond the current page |

```js
var result = await Fliplet.App.V3.Actions.get();
// result.actions — Array of action objects
// result.pagination — { total: Number, hasMore: Boolean }

result.actions.forEach(function (action) {
  console.log(action.id, action.name, action.active);
});

// With pagination
var result = await Fliplet.App.V3.Actions.get({
  limit: 10,
  offset: 0
});
console.log('Total actions:', result.pagination.total);
console.log('Has more:', result.pagination.hasMore);
```

### Action object structure

`getById`, `create`, and `update` resolve to the action object directly. `publish` returns the live action under an `action` property. `get` returns action objects in the `actions` array without `auditPolicy`.

```json
{
  "id": 12345,
  "appId": 67890,
  "name": "confirm-booking",
  "description": "Marks a booking as confirmed and notifies the customer",
  "code": "async function execute(context) { return { success: true }; }",
  "active": true,
  "environment": "server",
  "actionVersion": "v3",
  "auditPolicy": null,
  "triggers": [{"trigger": "manual"}],
  "dependencies": ["fliplet-datasources"],
  "assets": [
    {
      "name": "fliplet-datasources",
      "url": "https://cdn.fliplet.com/assets/fliplet-datasources/1.0/datasources.js",
      "path": "assets/fliplet-datasources/1.0/datasources.js"
    }
  ],
  "frequency": null,
  "timezone": null,
  "lastRunAt": "2024-01-15T10:30:00.000Z",
  "createdAt": "2024-01-01T00:00:00.000Z",
  "updatedAt": "2024-01-15T10:30:00.000Z"
}
```

| Field | Type | Description |
|-------|------|-------------|
| `id` | Number | Unique action ID. Use this for `update()`, `remove()`, `publish()`, `unpublish()`, `run()`, `runWithResult()` |
| `appId` | Number | ID of the app this action belongs to |
| `name` | String | Unique action name within the app |
| `description` | String or null | Free-text description set on the action, or `null` if not set |
| `code` | String | The JavaScript source code |
| `active` | Boolean | Whether the action is enabled |
| `environment` | String | `"server"`, `"client"`, or `"any"` |
| `actionVersion` | String | Always `"v3"` for V3 actions |
| `auditPolicy` | Object or null | Saved server audit policy for this action version, or `null` when no policy is set. Older APIs may omit this field. |
| `triggers` | Array | Array of trigger configuration objects |
| `dependencies` | Array | Array of dependency package names or URLs as provided during creation |
| `assets` | Array | Resolved asset URLs for each dependency (read-only, populated by the system). Each asset has `name` (String), `url` (String), and `path` (String) |
| `frequency` | String or null | Cron expression if scheduled, otherwise `null` |
| `timezone` | String or null | IANA timezone name if set, otherwise `null` |
| `lastRunAt` | String (ISO 8601) or null | Timestamp of the last execution, or `null` if never run |
| `createdAt` | String (ISO 8601) | Timestamp when the action was created |
| `updatedAt` | String (ISO 8601) | Timestamp when the action was last updated |

## Get a single action

Use `Fliplet.App.V3.Actions.getById()` to retrieve a single development V3 action by its ID.

- **Parameters:** `id` (Number) — The action ID
- **Returns:** Promise resolving to the **action object** directly (not wrapped in `{ action }`)

```js
var result = await Fliplet.App.V3.Actions.getById(12345);
// result — the action object (see Action object structure above)
console.log(result.name);   // 'confirm-booking'
console.log(result.active); // true
```

## Update an action

Use `Fliplet.App.V3.Actions.update()` to update any property of the **master** action. You can update `name`, `code`, `description`, `active`, `environment`, `triggers`, `dependencies`, `frequency`, `timezone`, and `auditPolicy`. Include only the properties you want to change. Pass `description: null` (or an empty string) to clear an existing description.

- **Parameters:**
  - `id` (Number) — The action ID (must be the master action, not the production version)
  - `data` (Object) — Object with properties to update
- **Returns:** Promise resolving to the updated **action object** directly (not wrapped in `{ action }`)

<p class="warning">You can <strong>not</strong> update a published (production) action directly. Update the master action and call <code>publish()</code> again to push changes to production.</p>

```js
var result = await Fliplet.App.V3.Actions.update(12345, {
  name: 'confirm-booking-v2',
  code: `async function execute(context) {
    return { updated: true };
  }`,
  active: true,
  environment: 'server',
  triggers: [{ trigger: 'manual' }],
  dependencies: []
});
// result — the updated action object (returned directly, not wrapped)
// If this action is published, you must call publish() again to push the changes to production
```

## Control what the audit log stores

Set `auditPolicy` to control what Fliplet writes to future audit logs for a V3 action's manual, scheduled and event-triggered **server** runs. This includes `any` actions when they run on the server. The action receives the full `context.payload`, and callers using `runWithResult()` receive the full result. Actions without a policy keep their existing logging. The policy applies to the action log. A separate log record that triggered the action, for example, keeps its own data.

### Configure the policy

Before previewing a policy or saving it on an action, call the list endpoint on the target API, `GET /v3/apps/:appId/actions?limit=1`. Proceed only when the response contains top-level `auditPolicySupported: true`.

Pass an `auditPolicy` object to `create()` or `update()`. Each update that includes a policy object replaces the saved policy, so include both sides if you want to keep rules on both payload and result. A missing side or an empty rule object leaves that side eligible for logging. For `payload` selectors, `$` is `context.payload`. For `result` selectors, `$` is the value `execute()` returns. Include a `data` property in a result selector only if `execute()` returns an object with that property. The audit response wraps the projected result in `data` for display.

| Rule | What the audit log stores |
|------|---------------------------|
| `allow` | Keeps only the listed leaf values. With no allowlist, all values are eligible. An empty allowlist keeps no original values. |
| `omit` | Removes the value and any data inside it. |
| `redact` | Replaces the value and any data inside it with `[REDACTED]`. |

At the same path, omission takes priority over redaction, then allow. An omitted or redacted parent hides its children. A redaction can appear for a matched field outside the allowlist. A path that matches no value adds no field.

Use exact normalized JSONPath. For example, `$['items'][1]['email']` selects the second item's email. Array indexes start at zero and refer to fixed positions. Use the path to the entire array if positions vary and you need to omit or mask all its values. When filtering an array leaves a gap before a retained item, the log uses `null` in that position. Use `$` for the whole payload or result. For example, `{ "omit": ["$"] }` drops that entire side, and `{ "redact": ["$"] }` masks it.

```js
const capability = await Fliplet.API.request('v3/apps/67890/actions?limit=1');
if (capability.auditPolicySupported !== true) {
  throw new Error('This API does not support V3 action audit policies');
}

await Fliplet.App.V3.Actions.update(12345, {
  auditPolicy: {
    payload: { allow: ["$['accountId']"] },
    result: { redact: ["$['recoveryCode']"] }
  }
});
```

For that policy, the audit record can contain `data.payload.accountId`, and a returned `recoveryCode` appears as `[REDACTED]` in `data.result.data`. The caller still receives the original recovery code.

### Preview a proposed policy

App editors can use `POST /v3/apps/:appId/actions/audit-policy/preview` on the master (development) app when the list endpoint reports `auditPolicySupported: true`. The preview applies the policy to fictional samples without saving a policy, running an action, or writing an execution audit record.

Send an `auditPolicy` object and at least one sample, `payload` or `result`, as JSON. Use the raw value that `execute()` would return on success as `result`. JSON `null` is a valid sample. The combined policy and samples have a 16 KiB limit.

**Fictional request body**

```json
{
  "auditPolicy": {
    "payload": { "allow": ["$['accountId']"] },
    "result": { "redact": ["$['recoveryCode']"] }
  },
  "payload": {
    "accountId": 42,
    "password": "fictional-password"
  },
  "result": {
    "recoveryCode": "fictional-recovery-code"
  }
}
```

**Preview response**

```json
{
  "status": "AUDIT_POLICY_PREVIEWED",
  "data": {
    "payload": { "accountId": 42 },
    "result": {
      "success": true,
      "data": { "recoveryCode": "[REDACTED]" }
    }
  },
  "omitted": {}
}
```

The response's `data` contains the projected audit fields, and `omitted` reports any side the filter could not process. Fields excluded by the policy are left out of `data`.

### Verify or clear the saved policy

Read `(await Fliplet.App.V3.Actions.getById(12345)).auditPolicy` to verify the saved development policy. A schedule can run in development, so save its policy before enabling it. When publishing to a live app, inspect `(await Fliplet.App.V3.Actions.publish(12345)).action.auditPolicy` to verify the live copy. To verify what Fliplet actually stored, use a run you are authorized to make and pass fictional values, then inspect `getLogs()` for that run.

Leave `auditPolicy` out of an update to preserve it. To clear it and restore default audit logging for future runs, use the following update on a supported API and republish if the live action should also change.

```js
await Fliplet.App.V3.Actions.update(12345, { auditPolicy: null });
```

## Temporarily deactivate an action

Updating the master action with `active: false` disables the master only. If a production copy exists, publish that disabled action to apply the change to it too. Keep its existing `frequency` until the schedules have been stopped. Alternatively, `unpublish()` removes the production copy and its schedule, but leaves the master; unpublishing alone does not stop an active master schedule. Verify both copies and their run logs. A request already in progress can still finish.

```js
var result = await Fliplet.App.V3.Actions.update(12345, {
  active: false
});
// For an already-published action, apply the disabled state to production:
await Fliplet.App.V3.Actions.publish(12345);
// Verify the master and production schedules have stopped.
// Requests already in progress can still finish.
```

## Delete an action

Use `Fliplet.App.V3.Actions.remove()` to delete an action. This deletes the master action. If a production version exists, it is also deleted.

- **Parameters:** `id` (Number) — The action ID (must be the master action)
- **Returns:** Promise that resolves when the action has been deleted

<p class="warning">You can <strong>not</strong> delete a production action directly. Delete the master action instead, which also removes the production version.</p>

```js
await Fliplet.App.V3.Actions.remove(12345);
// Both master and production versions have been deleted
```

## Publish an action

Use `Fliplet.App.V3.Actions.publish()` to copy one master action to production after the app itself has been published. This can also start the production copy's schedule when it is active and has a `frequency`; the master schedule is separate. See [Master vs production lifecycle](#master-vs-production-lifecycle).

- **Parameters:** `id` (Number) — The action ID
- **Returns:** Promise resolving to `{ action: <published production action object> }`

```js
var result = await Fliplet.App.V3.Actions.publish(12345);
// result.action — the published production action object
```

<p class="warning">If the app has not been published, <code>publish()</code> returns an <code>APP_NOT_PUBLISHED</code> error. Publish the app first, then publish the action.</p>

## Unpublish an action

Use `Fliplet.App.V3.Actions.unpublish()` to remove an action from production. The master version remains and can be republished later. Unpublishing does not disable the master; an active master with a `frequency` can continue running on schedule.

- **Parameters:** `id` (Number) — The action ID
- **Returns:** Promise that resolves when the action has been unpublished

```js
await Fliplet.App.V3.Actions.unpublish(12345);
// The action no longer runs in live apps
// The master version still exists and can be edited and republished
```

## Version history

Every time a V3 action is **created**, **updated**, or **restored**, the platform stores a snapshot of its configuration in a version history. This lets you browse how an action changed over time and roll back to an earlier configuration.

Version history is accessed through the REST API. Call the endpoints directly, or from app code via [`Fliplet.API.request()`](https://developers.fliplet.com/API/core/api.html). All examples below use `Fliplet.API.request()`.

The endpoints are served from your region's API host, the same hosts used elsewhere:

- `EU` `https://api.fliplet.com`
- `US` `https://us.api.fliplet.com`
- `CA` `https://ca.api.fliplet.com`

All three endpoints require **editor** permissions on the **master** app, and the action must be a V3 action.

### How snapshots are created

| When | `action` value on the snapshot |
|------|--------------------------------|
| `create()` | `create` |
| `update()` | `update` |
| `restore` (before applying the old config) | `pre-restore` |

- Snapshots are taken **after** the create/update succeeds. If snapshotting itself fails, the error is logged to the platform's error tracking but the API still returns success — versioning never blocks a write.
- A maximum of **100** snapshots are kept per action. When a new snapshot pushes the count over 100, the **oldest** snapshots are pruned.
- Restoring an action first takes a `pre-restore` snapshot of the current configuration, so a restore is itself undo-able (restore the `pre-restore` version to get back to where you were).
- Deleting an action cascades to its version history — all snapshots for that action are removed.

### What a snapshot contains

Each snapshot stores the full action configuration at that point in time:

`name`, `description`, `active`, `frequency`, `timezone`, `triggers`, `environment`, `code`, `actionVersion`, `dependencies`, `assets`, plus the internal `functions`, `widgetInstanceIds`, `masterTaskId`, and `productionTaskId` fields. For V3 actions, `functions` and `widgetInstanceIds` are empty. The snapshot also records the `action` reason (`create`, `update`, or `pre-restore`).

### List version history

Returns the snapshots for an action, most recent first. The list payload is a lightweight **summary** — only the fields listed in the table below are included; all other fields (`code`, `dependencies`, `assets`, `timezone`, `triggers`, `functions`, `widgetInstanceIds`, `masterTaskId`, `productionTaskId`, `actionVersion`) are omitted. Fetch a single version to get the full snapshot.

```
GET /v3/apps/:appId/actions/:actionId/versions
```

**Query parameters:**

| Parameter | Type | Required | Default | Description |
|-----------|------|----------|---------|-------------|
| `limit` | Number | No | 50 | Maximum number of versions to return (max 100) |
| `offset` | Number | No | 0 | Number of versions to skip (for pagination) |

**Summary fields returned per version:**

| Field | Type | Description |
|-------|------|-------------|
| `id` | Number | Unique version ID. Use this with the get/restore endpoints |
| `createdAt` | String (ISO 8601) | When the snapshot was taken |
| `userId` | Number or null | ID of the user who triggered the snapshot |
| `user` | Object or null | `{ id, firstName, lastName, email }` of that user, when available |
| `action` | String | Reason for the snapshot: `create`, `update`, or `pre-restore` |
| `name` | String | Action name at the time of the snapshot |
| `description` | String or null | Description at the time of the snapshot |
| `active` | Boolean | Whether the action was active |
| `environment` | String | `server`, `client`, or `any` |
| `frequency` | String or null | Cron expression, if scheduled |

```js
var response = await Fliplet.API.request({
  url: 'v3/apps/' + appId + '/actions/' + actionId + '/versions',
  method: 'GET'
});
// response.status — "VERSIONS_LISTED"
// response.versions — array of version summaries (most recent first)
// response.pagination — { limit, offset, total, hasMore }

response.versions.forEach(function (version) {
  console.log(version.id, version.action, version.createdAt);
});
```

Example response:

```json
{
  "status": "VERSIONS_LISTED",
  "versions": [
    {
      "id": 5012,
      "createdAt": "2026-05-21T13:07:15.000Z",
      "userId": 409996,
      "user": { "id": 409996, "firstName": "Nick", "lastName": "Smith", "email": "nick@company.com" },
      "action": "update",
      "name": "confirm-booking",
      "description": "Marks a booking as confirmed and notifies the customer",
      "active": true,
      "environment": "server",
      "frequency": null
    }
  ],
  "pagination": { "limit": 50, "offset": 0, "total": 12, "hasMore": false }
}
```

### Get a single version

Returns the **full** snapshot for one version, including `code`, `dependencies`, and `assets`.

```
GET /v3/apps/:appId/actions/:actionId/versions/:versionId
```

```js
var response = await Fliplet.API.request({
  url: 'v3/apps/' + appId + '/actions/' + actionId + '/versions/' + versionId,
  method: 'GET'
});
// response.status — "VERSION_RETRIEVED"
// response.version.data — the full configuration snapshot
```

Example response:

```json
{
  "status": "VERSION_RETRIEVED",
  "version": {
    "id": 5012,
    "createdAt": "2026-05-21T13:07:15.000Z",
    "userId": 409996,
    "user": { "id": 409996, "firstName": "Nick", "lastName": "Smith", "email": "nick@company.com" },
    "data": {
      "action": "update",
      "name": "confirm-booking",
      "description": "Marks a booking as confirmed and notifies the customer",
      "active": true,
      "frequency": null,
      "timezone": null,
      "functions": [],
      "triggers": [{ "trigger": "manual" }],
      "assets": [
        {
          "name": "fliplet-datasources",
          "url": "https://cdn.fliplet.com/assets/fliplet-datasources/1.0/datasources.js",
          "path": "assets/fliplet-datasources/1.0/datasources.js"
        }
      ],
      "environment": "server",
      "widgetInstanceIds": [],
      "masterTaskId": null,
      "productionTaskId": null,
      "code": "async function execute(context) { return { success: true }; }",
      "actionVersion": "v3",
      "dependencies": ["fliplet-datasources"]
    }
  }
}
```

<p class="warning">A <code>versionId</code> that does not exist for this action returns a <code>404</code> with status <code>VERSION_NOT_FOUND</code>.</p>

### Restore a version

Overwrites the action's current configuration with the configuration captured in a given snapshot.

```
POST /v3/apps/:appId/actions/:actionId/versions/:versionId/restore
```

The restore:

- Takes a `pre-restore` snapshot of the current configuration first, so the restore can itself be undone.
- Preserves the action's current identity, publish state, and `auditPolicy`. Clear the audit policy with an explicit action update.
- Re-applies the master's schedule if the restored configuration has a `frequency` and is `active`, even before publication. Restoring does not update an existing production copy; inspect both copies before restoring scheduled work.
- Writes an `appAction.v3.restore` audit log carrying both `restoredFromVersionId` and `preRestoreVersionId`.

```js
var response = await Fliplet.API.request({
  url: 'v3/apps/' + appId + '/actions/' + actionId + '/versions/' + versionId + '/restore',
  method: 'POST'
});
// response.status — "ACTION_RESTORED"
// response.action — the action object after the restore
// response.restoredFromVersionId — the version that was restored
// response.preRestoreVersionId — the snapshot of the state right before this restore
```

Example response:

```json
{
  "status": "ACTION_RESTORED",
  "action": { "id": 12345, "name": "confirm-booking", "active": true, "environment": "server", "isPublished": false },
  "restoredFromVersionId": 5012,
  "preRestoreVersionId": 5040
}
```

<p class="warning">You can <strong>not</strong> restore a published (production) action. Restoring returns a <code>403</code> with status <code>CANNOT_RESTORE_PRODUCTION</code> — restore the <strong>master</strong> action and republish instead.</p>

<p class="warning">If the snapshot's <code>name</code> now collides with a different action in the same app, the restore returns a <code>409</code> with status <code>NAME_ALREADY_EXISTS</code>. Rename or remove the conflicting action first.</p>

## Get the logs for an action

Each time an action runs, a log record is generated. Use `Fliplet.App.V3.Actions.getLogs()` to fetch these logs.

### Parameters

| Parameter | Type | Required | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | Number | No | — | Filter logs to a specific action ID. If omitted, returns logs for all actions in the app. |
| `where` | Object | No | — | Filter logs by conditions. Supports `type` (`"app.task.failed"` or `"app.task.completed"`), and `data` object with `taskId` (Number) |
| `limit` | Number | No | 50 | Maximum number of log entries to return |
| `offset` | Number | No | 0 | Number of log entries to skip (for pagination) |

### Return value

Returns a Promise resolving to:

| Property | Type | Description |
|----------|------|-------------|
| `count` | Number | Number of log entries returned |
| `logs` | Array | Array of log entry objects (most recent first) |

### Log entry object structure

Each log entry has this structure:

| Field | Type | Description |
|-------|------|-------------|
| `id` | Number | Unique log entry ID |
| `type` | String | Either `"app.task.completed"` (success) or `"app.task.failed"` (failure) |
| `createdAt` | String (ISO 8601) | Timestamp when the action execution finished |
| `data` | Object | Execution details (see below) |

The `data` object contains:

| Field | Type | Present | Description |
|-------|------|---------|-------------|
| `mode` | String | Always | `"scheduled"` for runs dispatched by the scheduler or server event worker. `"on-demand"` for manual and client analytics runs. |
| `runOn` | String | Always | `"server"` or `"client"` |
| `taskId` | Number | Always | The action ID that was executed |
| `payload` | JSON value | When recorded | The logged payload. An audit policy can filter fields, omit the entire payload, or replace it with `[REDACTED]`. Some scheduled runs have no stored payload. |
| `duration` | Number | Always | Execution time in milliseconds |
| `actionVersion` | String | Always | Always `"v3"` |
| `result` | Object | When a result is available | The logged server result, including for scheduled runs. On success it contains `success: true` and may contain a filtered or redacted `data` value. If the policy omits the entire result value, `success` remains and `data` is absent. |
| `error` | Object | On failure only | Error details. Runs with an audit policy store safe error details and exclude raw error text and stacks, including in nested result errors. |

For a run with an audit policy, a failure records safe outcome and error details even when the action returns a failure object. The payload policy applies if Fliplet confirms which action version ran. If a timeout prevents that confirmation, Fliplet omits the payload. Result values are omitted when unavailable. If Fliplet cannot safely apply the policy, it omits the affected value.

### Example: successful on-demand log entry

```json
{
  "id": 182174085,
  "type": "app.task.completed",
  "createdAt": "2026-03-12T08:38:49.315Z",
  "data": {
    "mode": "on-demand",
    "runOn": "server",
    "taskId": 130059,
    "payload": { "userId": 42, "testKey": "testValue" },
    "duration": 666,
    "actionVersion": "v3",
    "result": {
      "data": { "type": "manual", "success": true },
      "success": true
    }
  }
}
```

### Example: successful scheduled log entry

```json
{
  "id": 182173156,
  "type": "app.task.completed",
  "createdAt": "2026-03-12T08:35:03.650Z",
  "data": {
    "mode": "scheduled",
    "runOn": "server",
    "taskId": 130057,
    "duration": 747,
    "actionVersion": "v3",
    "result": {
      "data": { "processedCount": 12 },
      "success": true
    }
  }
}
```

Scheduled server execution logs can include the returned result. The saved policy controls which values appear there.

### Example: failed action log entry

```json
{
  "id": 182173910,
  "type": "app.task.failed",
  "createdAt": "2026-03-12T08:37:51.254Z",
  "data": {
    "mode": "on-demand",
    "runOn": "server",
    "taskId": 130058,
    "payload": {},
    "duration": 493,
    "actionVersion": "v3",
    "error": {
      "name": "ReferenceError",
      "message": "myVariable is not defined",
      "stack": "ReferenceError: myVariable is not defined\n    at execute ..."
    },
    "result": {
      "error": {
        "name": "ReferenceError",
        "message": "myVariable is not defined",
        "stack": "ReferenceError: myVariable is not defined\n    at execute ..."
      },
      "success": false,
      "errorObject": {}
    }
  }
}
```

### Usage

```js
// Fetch the last 50 action logs for all actions in the app
var response = await Fliplet.App.V3.Actions.getLogs();
// response.count — number of log entries returned
// response.logs — array of log entry objects (most recent first)

response.logs.forEach(function (log) {
  console.log(log.type);          // "app.task.completed" or "app.task.failed"
  console.log(log.data.mode);     // "scheduled" or "on-demand"
  console.log(log.data.duration); // execution time in ms

  if (log.type === 'app.task.failed') {
    console.error('Action', log.data.taskId, 'failed:', log.data.error.message);
  }
});

// Fetch the last 10 logs for a specific action
var response = await Fliplet.App.V3.Actions.getLogs({
  id: 12345,
  limit: 10
});
console.log(response.count, 'logs returned');
console.log(response.logs);

// Fetch only failed logs for a specific action with pagination
var response = await Fliplet.App.V3.Actions.getLogs({
  id: 12345,
  where: {
    type: 'app.task.failed',
    data: { taskId: 12345 }
  },
  limit: 10,
  offset: 0
});
console.log(response.logs); // only failed log entries

// Fetch only successful logs
var response = await Fliplet.App.V3.Actions.getLogs({
  where: {
    type: 'app.task.completed'
  }
});
console.log(response.logs); // only successful log entries
```

## Error responses

All error responses follow this format:

```json
{
  "status": "ERROR_STATUS_CODE",
  "error": "Human-readable error message"
}
```

### Validation errors

| Status | Description |
|--------|-------------|
| `NAME_REQUIRED` | Action name is required |
| `NAME_EMPTY` | Action name cannot be empty |
| `NAME_TOO_LONG` | Name exceeds 255 characters |
| `NAME_INVALID_CHARS` | Name contains invalid characters (only letters, numbers, dashes and underscores allowed) |
| `NAME_ALREADY_EXISTS` | Name already used by another action in this app |
| `DESCRIPTION_INVALID` | Description must be a string |
| `DESCRIPTION_TOO_LONG` | Description exceeds 1000 characters |
| `CODE_REQUIRED` | Code is required for V3 actions |
| `CODE_EMPTY` | Code cannot be empty |
| `CODE_VALIDATION_FAILED` | Code failed validation — either the `execute` function is missing, the function is not `async`, or required dependencies are not listed |
| `ENVIRONMENT_INVALID` | Invalid environment value (must be `"server"`, `"client"`, or `"any"`) |
| `FREQUENCY_INVALID` | Invalid cron expression |
| `FREQUENCY_TOO_FREQUENT` | Frequency is set to run every minute (`* * * * *`) |
| `TIMEZONE_INVALID` | Invalid timezone name (must be a valid IANA timezone) |
| `TRIGGERS_INVALID` | Triggers must be an array |
| `TRIGGER_TYPE_INVALID` | Invalid trigger type (must be `"manual"`, `"schedule"`, `"log"`, or `"analytics"`) |
| `TRIGGER_NOT_ALLOWED` | Trigger not allowed for the given environment (e.g., `analytics` on `server`, or `schedule` on `client`) |
| `DEPENDENCIES_INVALID` | Invalid dependencies format (must be an array of strings) |

### Operational errors

| Status | Description |
|--------|-------------|
| `ACTION_NOT_FOUND` | No action found with the given ID or name |
| `ACTION_NOT_V3` | Action exists but is not a V3 action (it is a legacy V2 action) |
| `VERSION_NOT_FOUND` | No version found with the given ID for this action |
| `CANNOT_UPDATE_PRODUCTION` | Cannot update a published action directly — update the master and republish |
| `CANNOT_DELETE_PRODUCTION` | Cannot delete a production action directly — delete the master action instead |
| `CANNOT_RESTORE_PRODUCTION` | Cannot restore a published (production) action directly — restore the master action and republish |
| `CLIENT_ACTION_NOT_RUNNABLE` | Client-only actions cannot be run on the server via `run()` or `runWithResult()` |
| `ACTION_INACTIVE` | Cannot run an inactive action — set `active: true` first |
| `APP_NOT_PUBLISHED` | App must be published before publishing an action |
| `ACTION_NOT_PUBLISHED` | Action is not published (attempting to unpublish an action that is not published) |
| `EXECUTION_FAILED` | Action execution failed (runtime error in the `execute()` function) |
| `PUBLISH_FAILED` | Failed to publish action |
| `RESTORE_FAILED` | Failed to restore the action to the requested version |

## Rate limits

| Operation | Limit |
|-----------|-------|
| CRUD operations (`get`, `getById`, `create`, `update`, `remove`) and version reads (list / get versions) | 60 requests per 60 seconds |
| Run action (`run`, `runWithResult`) | 30 requests per 60 seconds |
| Publish / Unpublish / Restore version | 10 requests per 60 seconds |

<p class="warning">Rate limits are per app, not per action. Exceeding the limit results in a <code>429</code> HTTP status code.</p>

## JS API methods summary

| Method | Parameters | Returns | Description |
|--------|------------|---------|-------------|
| `Fliplet.App.V3.Actions.get(options)` | `{ limit, offset }` | `{ actions, pagination }` | List actions with pagination |
| `Fliplet.App.V3.Actions.getById(id)` | `id` (Number) | `action` (object) | Get a single action by ID |
| `Fliplet.App.V3.Actions.create(data)` | See [Create parameters](#parameters) | `action` (object) | Create a new master action |
| `Fliplet.App.V3.Actions.update(id, data)` | `id` (Number), `data` (Object) | `action` (object) | Update a master action |
| `Fliplet.App.V3.Actions.remove(id)` | `id` (Number) | void | Delete an action (master + production) |
| `Fliplet.App.V3.Actions.run(nameOrId, payload)` | `nameOrId` (String/Number), `payload` (Object) | Promise<void> | Run without the action's return value; server queues, client waits |
| `Fliplet.App.V3.Actions.runWithResult(nameOrId, payload)` | `nameOrId` (String/Number), `payload` (Object) | Server result object; direct `execute()` value on client | Run action and wait for result; see result handling above |
| `Fliplet.App.V3.Actions.publish(id)` | `id` (Number) | `{ action }` | Publish master to production |
| `Fliplet.App.V3.Actions.unpublish(id)` | `id` (Number) | void | Remove from production |
| `Fliplet.App.V3.Actions.getLogs(options)` | `{ id, where, limit, offset }` | `{ count, logs }` | Get execution logs |

## Debug an action

Use DevTools in the app tab for actions running on the client. A server action
runs in a separate browser on Fliplet's servers, so a breakpoint in your app
tab cannot pause it.

For an action with a saved audit policy, opening
`GET /v3/apps/:appId/actions/:actionId/compile?html` in a browser or calling
`Fliplet.App.V3.Actions.compile(id)` returns HTTP `409`
(`AUDIT_PROTECTION_REQUIRED`).

1. To check what a proposed policy would store, [preview it](#preview-a-proposed-policy)
   with fictional input and output. Previewing leaves the action and stored logs untouched.
2. To check what the action actually does, run an active server action in a
   test app with fictional input. Call `runWithResult(id, payload)` and
   inspect `result.success` and `result.data`.
3. To verify what Fliplet stored for that run, use `getLogs({ id })` and check
   the run's audit record. For the [example policy](#configure-the-policy),
   the caller gets the original recovery code and the stored result shows
   `[REDACTED]`.

## Troubleshooting

### Whitelist inbound requests from App Actions

If you use an app action to make requests to your server, you may need to whitelist the IP address that Fliplet's infrastructure uses. Use the relevant IP for your region:

- Canadian customers: `3.98.9.146`
- European customers: `52.212.7.119`
- US customers: `54.151.38.62`
