---
title: "Email sender name and template configuration"
description: "Email configuration: change From name, Reply-To, recipients and templates for verification codes, sign-in and registration confirmations, with domain overrides."
type: guide
tags: [js-api, v3, email, sender, templates, authentication]
v3_relevant: true
deprecated: false
---

# Email sender name and template configuration

Email configuration belongs to the flow that sends the message. A sign-in email, form confirmation, scheduled report and invitation can use different settings even when they come from the same app. There is no single app email template that controls every flow.

## Find the sending flow

| Message | Where to inspect or change it | Scope |
|---|---|---|
| Sign-in code or sign-in link for an app user | The login Data Source's `definition.validation.email.template`. See [authentication email settings](auth#authentication-email-settings) | All callers sharing that Data Source template, including legacy validation and reset flows |
| No-account sign-in email | `app.settings.signIn.noAccountTemplate` | The matching app sign-in configuration. Subject and HTML only |
| Password-reset code for a Data Source user | The same `definition.validation.email.template` used by validation | Not a separate password-reset template. Preserve any existing sign-in link content |
| Data Source email hook, often a form confirmation or notification | The email hook's `payload` in the Data Source's `hooks` array | That hook and its configured events and conditions |
| Email sent by an App Action or custom app code | The options passed to `Fliplet.Communicate.sendEmail()` or each batch message | That call. Find the saved Action or code that constructs it |
| External integration using Fliplet's mail service | The request body sent to the [Communicate REST API](../../REST-API/fliplet-communicate) | That request |
| Form email | Inspect whether submission runs a Data Source hook, App Action or Communicate call | Change the actual sender. The form label alone does not identify it |
| Device email composer or `mailto:` link | [Compose an email](../fliplet-communicate#compose-an-email) options and the user's mail application | The device account sends it. Fliplet server sender defaults do not control it |
| External email provider | The provider integration and its own sender/template configuration | Fliplet mailer settings do not change emails sent directly by another service |
| Fliplet account verification, Studio password reset, platform notifications and collaborator invitations | Platform-owned templates and the relevant platform flow | An app authentication template does not customize these messages |

Inspect the saved configuration and sending code to identify which flow owns an existing email. Merge individual field changes into the current object to preserve recipients, template content, hooks, validation rules and unrelated settings.

## Sender name, sender address and replies

These are independent message fields:

| Field | Purpose |
|---|---|
| `from_name` | Display name beside the sender address |
| `from_email` | Actual From address. Custom addresses require an eligible, verified/claimed domain and caller identity |
| `headers['Reply-To']` | Address replies should go to. Does not change the From address |
| `to` | Array of recipients, each with `email` and a `type` of `to`, `cc` or `bcc`. `name` is optional |
| `subject`, `html` | Subject and HTML body |

The shared mailer starts with `Fliplet <system@fliplet.com>` and `Reply-To: no-reply@fliplet.com`. The final sender can change through the organization or app custom-domain settings:

- When a message uses the default or another trusted Fliplet sender, a selected verified custom domain replaces the From address with its default email **and replaces `from_name` with the organization name**, even when the message explicitly supplied `from_name`.
- If the plan supports organization email domains, Fliplet checks the first configured domain. A pending domain blocks the override, even if a later domain or the app domain is verified. Both domain and DNS verification must succeed.
- If there is no organization domain to check, Fliplet can use the app domain when the sending flow supplies an app ID. Communicate can supply this ID. Sign-in, validation and password-reset emails do not use the app domain.
- Explicit message headers are applied after system and custom-domain defaults. An explicit `headers['Reply-To']` therefore wins. Otherwise the selected custom domain uses `no-reply@<domain>`.
- A custom `from_email` is validated separately. It is not a way to bypass domain verification. The current sign-in, legacy validation and Data Source hook send paths do not pass the user identity required for arbitrary custom From addresses. Use their supported template fields and configured domain defaults instead.

Therefore, changing only `from_name` can change the display name when no custom-domain override applies, but cannot guarantee a different visible name for an organization with a verified custom-domain default. Check the relevant domain configuration and final sender together. Changing the organization name affects more than one email flow and is not an appropriate substitute for a requested per-message edit.

See the [custom email domain setup guide](https://help.fliplet.com/custom-email-domain/) for domain configuration. Allowed **sign-in email domains** decide who may log in. They do not verify a sending domain or configure a From address.

## Configure a notification or confirmation

For a Communicate call, place the fields in its options. For a Data Source email hook, place the same fields in the existing hook's `payload`:

```json
{
  "from_name": "Event team",
  "headers": {
    "Reply-To": "events@example.org"
  },
  "to": [
    { "email": "attendee@example.org", "type": "to" },
    { "email": "organizer@example.org", "type": "cc" }
  ],
  "subject": "Registration received",
  "html": "<p>Thank you for registering.</p>"
}
```

Merge these message fields into the existing payload and keep the hook's `runOn` and `conditions`. A Data Source hook renders string values in its payload against entry data. A Communicate call can render its options using the data argument. See [Communicate](../fliplet-communicate). An [App Action](../core/app-actions-v3#example-send-an-email) using this API needs the `fliplet-communicate` dependency. Avoid adding a second send path when a hook or Action already sends the message.

## Authentication templates have narrower behavior

For a known account's sign-in email or validation/reset code, set sender name and Reply-To on `definition.validation.email.template`. The mailer rules above still apply. A recipient is added automatically from the configured `toColumn` (sign-in falls back to the requested address when that column is empty). Keep authentication codes and links limited to the account owner. Existing template `to` entries are also retained by the server, so check for unintended extra recipients when reviewing an authentication template.

Only the authentication template's `subject` and `html` are rendered with authentication variables. A value such as {% raw %}`{{appName}}`{% endraw %} in `from_name`, Reply-To or a configured recipient address is not interpolated by this path. Use literal values for those fields. This differs from Data Source hooks, which render strings throughout their payload.

The no-account template only reads `subject` and `html` and sends to the requested address. Adding `from_name`, `headers` or `to` to `signIn.noAccountTemplate` does not configure those fields. It receives no code or link variables. See [authentication email settings](auth#authentication-email-settings) for the supported variables, code/link expiry and the distinction from session idle timeout.

## Platform and invitation boundaries

Fliplet account verification, Studio account password reset, billing notifications and collaborator invitations use platform-owned templates. Changing a generated app's sign-in template, a Data Source hook or an App Action does not update those templates. They may still use shared mailer defaults when their calling flow supplies organization context.

For example, an app collaborator invitation sets Reply-To to the inviter and chooses an invitation template based on the invitation type. Sharing a live app can supply supported invitation content, but is not an app-wide sender override. Changes to these messages belong to the relevant platform flow.

## Verify the requested change

Read back the saved configuration and check the final field values, recipients and any shared-template consumers. Preview/render subject and HTML with representative variables, including the code-only sign-in state where `link` is empty. Check sender precedence separately from template rendering.

For a delivery test, use the intended environment and an authorized test recipient. Inspect the received From name/address, Reply-To, To/CC, subject, links and body. Verify BCC delivery in the controlled BCC mailbox or provider envelope because BCC addresses are hidden from recipient headers. A successful API response, queue entry or saved template is not inbox-delivery evidence. Sign-in requests deliberately return the same response for known and unknown addresses, before email delivery completes. Non-production email subjects are prefixed with the environment name.

## Related

- [Authentication patterns and email settings](auth)
- [Communicate JS API](../fliplet-communicate)
- [Communicate REST API](../../REST-API/fliplet-communicate)
- [Data Source hooks](../../Data-Source-Hooks#send-an-email)
- [Email provider UI](../providers/email)
