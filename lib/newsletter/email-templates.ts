/**
 * Transactional & broadcast email templates for teddykim.com (@teddykim).
 *
 * All links are constructed dynamically from the request-derived origin — zero
 * hardcoded application URLs. Styling uses light `linear` tokens.
 */

export const DEFAULT_FROM_EMAIL = "newsletter@teddykim.com";

/**
 * Non-throwing Resend configuration accessor for env-gated dev/preview paths.
 * Returns null when RESEND_API_KEY is unset so callers can log and skip cleanly
 * instead of failing with a 500 error.
 */
export function getOptionalResendConfig(): {
  apiKey: string;
  from: string;
} | null {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return null;
  return {
    apiKey,
    from: process.env.NEWSLETTER_FROM_EMAIL?.trim() || DEFAULT_FROM_EMAIL,
  };
}

export const SUBSCRIBE_CONFIRM_SUBJECT =
  "Confirm your subscription to teddykim.com";
export const WELCOME_EMAIL_SUBJECT = "Welcome to teddykim.com";
export const NEWSLETTER_CONSENT_TEXT =
  "By subscribing, you agree to receive weekly engineering notes and video companion emails from teddykim.com (@teddykim). Double opt-in required; unsubscribe anytime with one click.";

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function stripTrailingSlashes(url: string): string {
  return url.replace(/\/+$/, "");
}

export function buildConfirmUrl(origin: string, rawToken: string): string {
  return `${stripTrailingSlashes(origin)}/api/newsletter/confirm?token=${encodeURIComponent(rawToken)}`;
}

export function buildUnsubscribeUrl(origin: string, token: string): string {
  return `${stripTrailingSlashes(origin)}/api/newsletter/unsubscribe?token=${encodeURIComponent(token)}`;
}

/**
 * RFC 8058 one-click unsubscribe headers required on all outbound emails.
 */
export function buildListUnsubscribeHeaders(
  unsubscribeUrl: string
): Record<string, string> {
  return {
    "List-Unsubscribe": `<${unsubscribeUrl}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

function wrapEmailLayout(title: string, innerHtml: string, footerHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#FCFCFD;color:#1A1B25;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif;line-height:1.6;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#FCFCFD;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#FFFFFF;border:1px solid #E4E5EB;border-radius:6px;padding:32px;">
          <tr>
            <td>
              <p style="margin:0 0 20px 0;font-size:13px;font-weight:600;color:#5E6AD2;letter-spacing:0.02em;">teddykim.com · @teddykim</p>
              ${innerHtml}
              <hr style="margin:28px 0 16px 0;border:0;border-top:1px solid #E4E5EB;" />
              <div style="font-size:12px;color:#6B6F80;line-height:1.5;">
                ${footerHtml}
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildSubscribeConfirmHtml({
  confirmUrl,
}: {
  confirmUrl: string;
}): string {
  const safeUrl = escapeHtml(confirmUrl);
  const inner = `
              <h1 style="margin:0 0 12px 0;font-size:22px;font-weight:600;color:#1A1B25;line-height:1.3;">Confirm your subscription</h1>
              <p style="margin:0 0 20px 0;font-size:15px;color:#1A1B25;">Click the button below to confirm your email address and start receiving weekly engineering notes and @teddykim video companion writeups.</p>
              <p style="margin:0 0 24px 0;">
                <a href="${safeUrl}" style="display:inline-block;background-color:#5E6AD2;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:500;padding:12px 20px;border-radius:6px;">Confirm subscription</a>
              </p>
              <p style="margin:0;font-size:13px;color:#6B6F80;">Or copy and paste this link into your browser:</p>
              <p style="margin:6px 0 0 0;font-size:12px;color:#5E6AD2;word-break:break-all;">${safeUrl}</p>`;
  const footer = `
                <p style="margin:0;">This link expires in 24 hours. If you did not request this email, you can safely ignore it — you will not be subscribed.</p>`;
  return wrapEmailLayout(SUBSCRIBE_CONFIRM_SUBJECT, inner, footer);
}

export function buildSubscribeConfirmText({
  confirmUrl,
}: {
  confirmUrl: string;
}): string {
  return [
    "teddykim.com (@teddykim)",
    "",
    "Confirm your subscription:",
    confirmUrl,
    "",
    "This link expires in 24 hours.",
    "If you did not request this email, you can safely ignore it — you will not be subscribed.",
  ].join("\n");
}

export function buildWelcomeEmailHtml({
  siteUrl,
  unsubscribeUrl,
}: {
  siteUrl: string;
  unsubscribeUrl: string;
}): string {
  const safeSiteUrl = escapeHtml(stripTrailingSlashes(siteUrl));
  const safeUnsubUrl = escapeHtml(unsubscribeUrl);
  const inner = `
              <h1 style="margin:0 0 12px 0;font-size:22px;font-weight:600;color:#1A1B25;line-height:1.3;">You&rsquo;re subscribed</h1>
              <p style="margin:0 0 16px 0;font-size:15px;color:#1A1B25;">Thanks for confirming your email address. You&rsquo;ll receive weekly engineering notes, @teddykim YouTube video companion writeups, and checklists.</p>
              <p style="margin:0 0 24px 0;">
                <a href="${safeSiteUrl}/blog" style="display:inline-block;background-color:#5E6AD2;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:500;padding:12px 20px;border-radius:6px;">Read the latest notes</a>
              </p>
              <p style="margin:0;font-size:14px;color:#6B6F80;">Browse past issues anytime in the <a href="${safeSiteUrl}/newsletter" style="color:#5E6AD2;">newsletter archive</a>.</p>`;
  const footer = `
                <p style="margin:0 0 6px 0;">You&rsquo;re receiving this email because you confirmed your subscription to teddykim.com (@teddykim).</p>
                <p style="margin:0;"><a href="${safeUnsubUrl}" style="color:#6B6F80;text-decoration:underline;">Unsubscribe in one click</a></p>`;
  return wrapEmailLayout(WELCOME_EMAIL_SUBJECT, inner, footer);
}

export function buildWelcomeEmailText({
  siteUrl,
  unsubscribeUrl,
}: {
  siteUrl: string;
  unsubscribeUrl: string;
}): string {
  const base = stripTrailingSlashes(siteUrl);
  return [
    "teddykim.com (@teddykim)",
    "",
    "You're subscribed!",
    "",
    "Thanks for confirming your email address. You'll receive weekly engineering notes, @teddykim YouTube video companion writeups, and checklists.",
    "",
    `Read the latest notes: ${base}/blog`,
    `Browse past issues: ${base}/newsletter`,
    "",
    "---",
    "You're receiving this email because you confirmed your subscription to teddykim.com (@teddykim).",
    `Unsubscribe: ${unsubscribeUrl}`,
  ].join("\n");
}

/**
 * Inject a CAN-SPAM compliant footer with a one-click unsubscribe link into a
 * broadcast HTML body (immediately before </body> if present, else appended).
 */
export function injectBroadcastHtmlFooter(
  html: string,
  unsubscribeUrl: string
): string {
  const safeUnsubUrl = escapeHtml(unsubscribeUrl);
  const footer = `<div style="margin:32px auto 0 auto;max-width:600px;padding:16px 0 24px 0;border-top:1px solid #E4E5EB;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif;font-size:12px;color:#6B6F80;line-height:1.5;">
  <p style="margin:0 0 6px 0;">You&rsquo;re receiving this email because you subscribed to teddykim.com (@teddykim).</p>
  <p style="margin:0;"><a href="${safeUnsubUrl}" style="color:#6B6F80;text-decoration:underline;">Unsubscribe in one click</a></p>
</div>`;

  const bodyCloseIndex = html.search(/<\/body\s*>/i);
  if (bodyCloseIndex !== -1) {
    return `${html.slice(0, bodyCloseIndex)}${footer}\n${html.slice(bodyCloseIndex)}`;
  }
  return `${html}\n${footer}`;
}

/**
 * Append a CAN-SPAM compliant plain-text footer with an unsubscribe link.
 */
export function appendBroadcastTextFooter(
  text: string,
  unsubscribeUrl: string
): string {
  return [
    text.trimEnd(),
    "",
    "---",
    "You're receiving this email because you subscribed to teddykim.com (@teddykim).",
    `Unsubscribe: ${unsubscribeUrl}`,
  ].join("\n");
}
