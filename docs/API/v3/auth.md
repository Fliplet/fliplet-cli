---
title: "V3 Authentication Patterns"
description: "Email sign-in with sendSignInEmail, password login and reset, template settings, session idle timeout and maximum duration, logout and protected routes."
type: guide
tags: [js-api, v3, auth, sessions]
v3_relevant: true
deprecated: false
---

# V3 Authentication Patterns

Authentication in V3 apps uses the `Fliplet.Session` API to authenticate users against a Data Source. This page covers email sign-in, email/password login, authentication email settings, session checks, logout, forgot-password and protected route patterns for V3 single-page apps.

For sender name, Reply-To, recipients and custom-domain precedence across email flows, see [Email configuration](email).

For SAML2/SSO configuration, use the SAML2 tab in App Settings (not code). For passwordless login, use [email sign-in](#email-sign-in-link-and-code). Existing apps built with the Email Verification component can use its [component reference](../components/email-verification). For the full Session API reference, see [Session JS APIs](../fliplet-session).

## Prerequisites

- A Data Source containing user records with an email column
- A password column only when supporting email/password login
- Security rules configured on the Data Source (see [Data Source Security](../../Data-source-security))
- The `fliplet-datasources` dependency added to your app

## Email Sign-In: Link and Code

Email sign-in sends a six-character code and, when available, a sign-in link. It uses the login Data Source selected by `app.settings.signIn.dataSourceId` and its email validation configuration. It does not require a password column. Use the [authentication email settings](#authentication-email-settings) below to configure the shared template and expiry values.

The following calls belong to separate login-screen events. Replace `dataSourceId` with the configured login Data Source ID.

```js
// Email form submission. A resolved request does not confirm delivery
// or whether this address has an account.
await Fliplet.Session.sendSignInEmail({
  dataSourceId: dataSourceId,
  email: emailInput.trim()
});
```

After this resolves, show a code field, Resend and Change email. A rejected request stays on the email step. Verify the entered code with:

```js
const result = await Fliplet.Session.authorize({
  passport: 'dataSource',
  dataSourceId: dataSourceId,
  email: emailInput.trim(),
  code: codeInput.trim()
});
// result.entry is the authenticated Data Source entry.
```

On login-screen load, consume a pending link once, before restoring a session or showing the form:

```js
const pending = Fliplet.Session.getPendingSignIn();

if (pending) {
  const result = await Fliplet.Session.authorize({
    passport: 'dataSource',
    dataSourceId: pending.dataSourceId,
    entryId: pending.entryId,
    token: pending.token
  });
  // Continue with result.entry, then navigate to the signed-in route.
}
```

`getPendingSignIn()` returns the pending object once and then `null`. The SDK consumes the link value from the page, so do not parse or store its token yourself. Handle failed code submissions with the same message and keep the address/code step available. A failed link returns to the email step with a generic request for a new email. Avoid exposing the server's detailed authentication error.

Always support code entry. Native apps and web apps without an eligible published address receive code-only email. A link opens the published web app and works only in the browser session that requested it. A new email replaces the preceding code and link. A request for an unknown address can resolve successfully and send the no-account email.

## Email/Password Login

### Basic Login

Authenticate a user against a Data Source using `Fliplet.Session.authorize()`. This creates a server-side session that persists across page navigations.

```js
async function loginUser(email, password, dataSourceId) {
  try {
    const session = await Fliplet.Session.authorize({
      passport: 'dataSource',
      dataSourceId: dataSourceId,
      where: {
        Email: email,
        Password: password
      }
    });

    // session.entries.dataSource.data contains the matched user record
    // e.g., { Email: 'user@company.com', Name: 'Jane Smith', Role: 'Editor' }
    const user = session.entries.dataSource.data;

    console.log('Logged in as:', user.Email);

    return session;
  } catch (error) {
    // Common errors:
    // - "Unauthorized" — email or password does not match any record
    // - Network errors — device is offline
    console.error('Login failed:', error.message || error);
    throw error;
  }
}
```

**Parameters for `Fliplet.Session.authorize()`:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `passport` | String | Yes | Must be `'dataSource'` for email/password login |
| `dataSourceId` | Number | Yes | The ID of the Data Source containing user records |
| `where` | Object | Yes | Field-value pairs to match. Typically `{ Email, Password }` |

**Returns:** `Promise<Session>` — the session object with `entries.dataSource.data` containing the matched user record.

**Errors:** Throws if credentials don't match or if the network request fails. The error does NOT reveal whether the email or password was wrong (security best practice).

### Login Screen Vue Component

A complete login screen as a Vue SFC for V3 apps:

```html
<template>
  <div class="login-screen">
    <div class="login-card">
      <h1>Sign In</h1>
      <form @submit.prevent="handleLogin">
        <div class="form-group">
          <label for="email">Email</label>
          <input
            id="email"
            v-model="email"
            type="email"
            required
            autocomplete="email"
            placeholder="you@company.com"
          />
        </div>
        <div class="form-group">
          <label for="password">Password</label>
          <input
            id="password"
            v-model="password"
            type="password"
            required
            autocomplete="current-password"
          />
        </div>
        <p v-if="errorMessage" class="error-text">{{ errorMessage }}</p>
        <button type="submit" :disabled="isLoading">
          {{ isLoading ? 'Signing in...' : 'Sign In' }}
        </button>
      </form>
      <p class="forgot-link">
        <a href="#" @click.prevent="$router.push('/forgot-password')">Forgot password?</a>
      </p>
    </div>
  </div>
</template>

<script>
// Replace with the actual Data Source ID for your users table
var USERS_DATA_SOURCE_ID = 123456;

export default {
  data: function() {
    return {
      email: '',
      password: '',
      errorMessage: '',
      isLoading: false
    };
  },
  methods: {
    handleLogin: async function() {
      this.errorMessage = '';
      this.isLoading = true;

      try {
        await Fliplet.Session.authorize({
          passport: 'dataSource',
          dataSourceId: USERS_DATA_SOURCE_ID,
          where: {
            Email: this.email,
            Password: this.password
          }
        });

        // Login successful — navigate to the home screen
        this.$router.push('/home');
      } catch (error) {
        this.errorMessage = 'Invalid email or password. Please try again.';
      } finally {
        this.isLoading = false;
      }
    }
  }
};
</script>

<style scoped>
.login-screen {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
  padding: 20px;
}
.login-card {
  width: 100%;
  max-width: 400px;
}
.form-group {
  margin-bottom: 16px;
}
.form-group label {
  display: block;
  margin-bottom: 4px;
  font-weight: 500;
}
.form-group input {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid #ddd;
  border-radius: 6px;
  font-size: 16px;
}
.error-text {
  color: #dc3545;
  font-size: 14px;
}
button[type="submit"] {
  width: 100%;
  padding: 12px;
  background: #4A90D9;
  color: white;
  border: none;
  border-radius: 6px;
  font-size: 16px;
  cursor: pointer;
}
button[type="submit"]:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.forgot-link {
  text-align: center;
  margin-top: 16px;
}
</style>
```

## Session Check

Check whether the user is logged in. Use this in your App shell component or route guards to protect screens.

```js
async function isLoggedIn() {
  try {
    var session = await Fliplet.User.getCachedSession();

    // getCachedSession returns the locally cached session (works offline).
    // session.entries.dataSource exists if the user logged in via email/password.
    return !!(session && session.entries && session.entries.dataSource);
  } catch (error) {
    return false;
  }
}
```

`Fliplet.User.getCachedSession()` is fast and works offline because it reads from local storage. Use it for UI decisions (show/hide content). `Fliplet.Session.get()` requests the session but can fall back to a stored session on failure. When an access decision requires a fresh read that fails on request errors, use the [session read without stored-session fallback](../fliplet-session#read-the-session-without-a-stored-session-fallback).

### Get the Logged-In User's Data

```js
async function getCurrentUser() {
  var session = await Fliplet.User.getCachedSession();

  if (!session || !session.entries || !session.entries.dataSource) {
    return null; // Not logged in
  }

  // Returns all columns from the user's Data Source record
  // e.g., { Email: 'jane@company.com', Name: 'Jane Smith', Role: 'Editor' }
  return session.entries.dataSource.data;
}
```

## Logout

Clear the session and redirect to the login screen. Redirect via your router so the platform-correct history backend is used (History API on web, hash on native). If you redirect by hand instead of through a router, branch on `Fliplet.Router.isNative()` — `history.pushState` + `Fliplet.Router.getBasePath()` on web, `location.hash` on native. See [V3 Routing](routing) for the full contract.

```js
// Called from a component that has a router instance in scope.
async function logout(router) {
  await Fliplet.Session.logout('dataSource');

  router.push('/login');
}
```

If you don't have a router handy (e.g., a framework-agnostic helper), use the History API directly:

```js
async function logout() {
  await Fliplet.Session.logout('dataSource');

  history.pushState({}, '', Fliplet.Router.getBasePath() + '/login');
  // Trigger your router's re-render. In vanilla setups, dispatch a popstate.
  window.dispatchEvent(new PopStateEvent('popstate'));
}
```

`Fliplet.Session.logout('dataSource')` clears the dataSource passport. To log out from all passport types (dataSource, saml2, flipletLogin), call `Fliplet.Session.logout()` with no arguments.

## Protected Routes with Vue Router Guards

In V3 apps using Vue Router, protect routes by checking the session before navigation. This section assumes the router was built per the V3 routing contract (History API, base path from `Fliplet.Router.getBasePath()`, routes from `Fliplet.Router.getRouteManifest()`). See the [Vue Router 4 example](routing#vue-router-4-vue-3) in the V3 Routing doc — or the sibling examples for other frameworks — before wiring the guard below.

### In the App Shell (App.vue)

Add a `beforeEach` guard to the router in your boot template's `initVueApp()` function. This does NOT go inside an SFC file. It goes in the boot HTML:

```js
// Inside initVueApp(), after creating the router:
router.beforeEach(function(to, from, next) {
  // Define which routes are public (accessible without login)
  var publicRoutes = ['/login', '/forgot-password', '/reset-password'];

  if (publicRoutes.indexOf(to.path) !== -1) {
    return next(); // Public route — allow
  }

  // Check session for protected routes
  Fliplet.User.getCachedSession().then(function(session) {
    if (session && session.entries && session.entries.dataSource) {
      next(); // Logged in — allow
    } else {
      next('/login'); // Not logged in — redirect to login
    }
  }).catch(function() {
    next('/login'); // Error checking session — redirect to login
  });
});
```

### Route Configuration

Define your routes so the login screen is accessible without authentication:

```js
routes: [
  { path: '/', redirect: '/home' },
  { path: '/login', name: 'Login', component: function() { return loadComponent(COMPONENT_FILES.Login); } },
  { path: '/forgot-password', name: 'ForgotPassword', component: function() { return loadComponent(COMPONENT_FILES.ForgotPassword); } },
  { path: '/home', name: 'Home', component: function() { return loadComponent(COMPONENT_FILES.Home); } },
  { path: '/settings', name: 'Settings', component: function() { return loadComponent(COMPONENT_FILES.Settings); } }
]
```

## Authentication Email Settings

First identify the existing login flow: a sign-in screen using `Fliplet.Session.sendSignInEmail()` uses the sign-in endpoints and `app.settings.signIn`. A legacy code screen using `dataSource.sendValidation()` uses the validation endpoints. Both read the login Data Source's `definition.validation.email`, including its single shared email template. Changing that template can also change password-reset emails on that Data Source.

| Setting | Stored at | Behavior |
|---|---|---|
| Sign-in email subject and body | `definition.validation.email.template.subject` and `.html` | Rendered server-side for a known account. Missing content uses the flow's default |
| Email verification code sender name | `definition.validation.email.template.from_name` | Literal display name, subject to the [custom-domain override](email#sender-name-sender-address-and-replies) |
| Reply address | `definition.validation.email.template.headers['Reply-To']` | Literal Reply-To address. Preserved over custom-domain defaults |
| Account lookup and delivery columns | `definition.validation.email.matchColumn` and `.toColumn` | Identify the user row and primary recipient. Do not change these for a display-name edit |
| Code expiry | `definition.validation.email.expire` | Minutes. Defaults to 10 and is capped at 10. A smaller positive value shortens it |
| Sign-in link expiry | `app.settings.signIn.linkLifetimeMinutes` | Defaults to 10 minutes, clamped to 1–60. Separate from code expiry |
| No-account email | `app.settings.signIn.noAccountTemplate` | `subject` and `html` only. No sender/header/recipient overrides |
| Session idle timeout | `definition.sessionIdleTimeoutMinutes` | Minutes of inactivity allowed for the Data Source login session. Does not change code or link expiry |
| Session maximum duration | `definition.sessionMaxDurationMinutes` | Maximum Data Source login session duration in minutes. Distinct from idle timeout |

The app's `signIn` settings apply when `signIn.dataSourceId` matches the login Data Source. They select the sign-in route, allowed domains, account creation behavior and no-account template. They do not replace `definition.validation.email.template`. Legacy `sendValidation()` does not read `app.settings.signIn`. Configure positive session timeout values on the Data Source definition through an authorized configuration change, preserving the rest of the definition. These values are used when the login session is created.

For known-account sign-in, subject and HTML can use {% raw %}`{{code}}`, `{{link}}`, `{{expire}}`, `{{expireDescription}}`, `{{linkExpireDescription}}`, `{{appName}}`, `{{appIcon}}`, `{{organisationName}}`, `{{email}}`{% endraw %} and the matched row's non-secret fields. Wrap link content in {% raw %}`{{#if link}}...{{/if}}`{% endraw %}: a code-only email is normal when a link cannot be issued. Keep the code and its expiry text even when a link is present. Legacy validation/reset renders the row fields plus code, expiry, app name and organization name, but does not supply a sign-in link. The no-account template receives only app name, app icon, organization name and recipient email.

When updating a Data Source through REST, `definition` is replaced as a whole. Read it first, merge the requested fields, then send the complete definition. Runtime tokens cannot change authentication templates, session limits or hooks on an existing Data Source. See [Data Source configuration updates](../../REST-API/fliplet-datasources#update-a-data-source-attributes) for the update contract.

Read and merge the existing template for a sender-only or Reply-To-only change. Preserve its subject, HTML and recipients. Keep unrelated definition and app settings. The [email configuration guide](email#authentication-templates-have-narrower-behavior) explains automatic recipients and why auth sender/header values do not interpolate variables.

## Forgot Password

For an app that already uses sign-in links, keep that sign-in flow and shared template when adding password reset. After the user signs in, use `Fliplet.Session.updateUserPassword()` with the configured password column. Do not replace its template with a code-only reset template.

For an existing legacy validation-code flow, password reset uses the Data Source validation APIs. Code generation, storage, email delivery, and verification all happen server-side. The client orchestrates the UI steps.

The flow uses three existing APIs:
1. `dataSource.sendValidation()` — server generates a code, stores it, sends it via email
2. `dataSource.validate()` — server verifies the code, marks the user as needing a password reset
3. `Fliplet.Session.updateUserPassword()` — server updates the password

**Do NOT build custom password reset logic.** These APIs handle code generation, expiry, and verification server-side. The send response does not return the reset code. The user enters the code received by email.

### Forgot Password Screen (Vue SFC)

```html
<template>
  <div class="forgot-password-screen">
    <div class="form-card">
      <h1>Reset Password</h1>

      <!-- Step 1: Enter email -->
      <div v-if="step === 'email'">
        <p>Enter your email address and we'll send you a verification code.</p>
        <form @submit.prevent="sendCode">
          <div class="form-group">
            <label for="reset-email">Email</label>
            <input id="reset-email" v-model="email" type="email" required />
          </div>
          <p v-if="errorMessage" class="error-text">{{ errorMessage }}</p>
          <button type="submit" :disabled="isLoading">
            {{ isLoading ? 'Sending...' : 'Send Code' }}
          </button>
        </form>
      </div>

      <!-- Step 2: Enter code -->
      <div v-if="step === 'verify'">
        <p>Enter the verification code sent to {{ email }}</p>
        <form @submit.prevent="verifyCode">
          <div class="form-group">
            <label for="code">Verification Code</label>
            <input id="code" v-model="code" type="text" required />
          </div>
          <p v-if="errorMessage" class="error-text">{{ errorMessage }}</p>
          <button type="submit" :disabled="isLoading">
            {{ isLoading ? 'Verifying...' : 'Verify Code' }}
          </button>
        </form>
      </div>

      <!-- Step 3: New password -->
      <div v-if="step === 'reset'">
        <p>Choose a new password.</p>
        <form @submit.prevent="resetPassword">
          <div class="form-group">
            <label for="new-password">New Password</label>
            <input id="new-password" v-model="newPassword" type="password" required minlength="8" />
          </div>
          <div class="form-group">
            <label for="confirm-password">Confirm Password</label>
            <input id="confirm-password" v-model="confirmPassword" type="password" required minlength="8" />
          </div>
          <p v-if="errorMessage" class="error-text">{{ errorMessage }}</p>
          <button type="submit" :disabled="isLoading">
            {{ isLoading ? 'Resetting...' : 'Reset Password' }}
          </button>
        </form>
      </div>

      <p class="back-link">
        <a href="#" @click.prevent="$router.push('/login')">Back to Sign In</a>
      </p>
    </div>
  </div>
</template>

<script>
var USERS_DATA_SOURCE_ID = 123456; // Replace with your Users data source ID
var EMAIL_COLUMN = 'Email';        // The column name for email in your data source
var PASSWORD_COLUMN = 'Password';  // The column name for password in your data source

export default {
  data: function() {
    return {
      step: 'email',
      email: '',
      code: '',
      newPassword: '',
      confirmPassword: '',
      errorMessage: '',
      isLoading: false,
      dataSource: null
    };
  },
  methods: {
    getDataSource: async function() {
      if (!this.dataSource) {
        this.dataSource = await Fliplet.DataSources.connect(USERS_DATA_SOURCE_ID);
      }
      return this.dataSource;
    },
    sendCode: async function() {
      this.errorMessage = '';
      this.isLoading = true;

      try {
        var ds = await this.getDataSource();
        var where = {};
        where[EMAIL_COLUMN] = this.email;

        // On success the server generates a code, stores it on the entry, sends it
        // via email, and returns 204. Invalid or missing input returns an error.
        await ds.sendValidation({
          type: 'email',
          where: where
        });

        this.step = 'verify';
      } catch (error) {
        this.errorMessage = 'Something went wrong. Please try again.';
      } finally {
        this.isLoading = false;
      }
    },
    verifyCode: async function() {
      this.errorMessage = '';
      this.isLoading = true;

      try {
        var ds = await this.getDataSource();

        // Server validates the code and marks the session for password reset.
        // This also logs the user in temporarily so updateUserPassword works.
        await ds.validate({
          type: 'email',
          where: {
            // The match column (email/identifier) is required alongside the code.
            [EMAIL_COLUMN]: this.email,
            code: this.code
          },
          requiresPasswordReset: true
        });

        this.step = 'reset';
      } catch (error) {
        this.errorMessage = 'Invalid or expired code. Please try again.';
      } finally {
        this.isLoading = false;
      }
    },
    resetPassword: async function() {
      this.errorMessage = '';

      if (this.newPassword !== this.confirmPassword) {
        this.errorMessage = 'Passwords do not match.';
        return;
      }

      if (this.newPassword.length < 8) {
        this.errorMessage = 'Password must be at least 8 characters.';
        return;
      }

      this.isLoading = true;

      try {
        // Server updates the password on the data source entry and logs out the user.
        await Fliplet.Session.updateUserPassword({
          newPassword: this.newPassword,
          passwordColumn: PASSWORD_COLUMN
        });

        // Password updated — redirect to login
        this.$router.push('/login');
      } catch (error) {
        this.errorMessage = 'Failed to reset password. Please try again.';
      } finally {
        this.isLoading = false;
      }
    }
  }
};
</script>
```

**API Reference for the forgot-password flow:**

| Step | Client calls | Server does |
|---|---|---|
| Send code | `dataSource.sendValidation({ type: 'email', where: { Email: '...' } })` | On success, generates code, stores on entry, sends email, returns 204. |
| Verify code | `dataSource.validate({ type: 'email', where: { Email: '...', code: '...' }, requiresPasswordReset: true })` | Validates code, checks expiry (10-minute default and cap), creates temporary session. |
| Reset password | `Fliplet.Session.updateUserPassword({ newPassword, passwordColumn })` | Updates password column on data source entry, logs out user. |

This is the same flow the V2 login widget uses. All security-critical operations (code generation, validation, password storage) happen server-side.

## Patterns — DO and DON'T

```js
// DO: Use Fliplet.Session.authorize() for email/password login
await Fliplet.Session.authorize({ passport: 'dataSource', dataSourceId: id, where: { Email, Password } });

// DON'T: Store session tokens in localStorage
// localStorage is partitioned in cross-origin iframes (Studio preview).
// Fliplet.Session handles storage internally.

// DO: Use Fliplet.User.getCachedSession() for session checks (fast, works offline)
var session = await Fliplet.User.getCachedSession();

// DON'T: Use Fliplet.Session.get() for every session check
// Session.get() makes a network request. Use getCachedSession() for UI decisions.

// DO: Use Vue Router guards for protected routes (see above)
// DON'T: Check the session inside every component's mounted() hook

// DO: Use Fliplet.Session.logout('dataSource') for dataSource logouts
// DON'T: Clear cookies or localStorage manually — the SDK handles cleanup

// DO: Show generic "Invalid email or password" errors
// DON'T: Reveal whether the email or password was wrong separately
```

## Related

- [Email configuration](email) — sender name, Reply-To, recipients, templates and custom-domain precedence across sending flows.
- [V3 Routing](routing) — base path, route manifest, `resolveRoute`, and post-login redirect pattern.
- [V3 App Bootstrap](app-bootstrap) — the three boot-HTML constraints every V3 app must satisfy.
- [Session JS APIs](../fliplet-session) — full session API reference
- [Login Component](../components/login) — V2 login component hooks
- [Email sign-in](#email-sign-in-link-and-code) — V3 passwordless login with a code and optional link
- [Email Verification component](../components/email-verification) — existing component-based verification flows
- [Data Source Security](../../Data-source-security) — security rules for user data sources
- [App Security](../../App-security) — app-level access control rules
