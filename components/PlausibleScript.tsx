import Script from "next/script";

/**
 * PlausibleScript — loads Plausible Analytics using the per-site script ID
 * snippet format (`pa-<scriptId>.js`).
 *
 * Environment variable: NEXT_PUBLIC_PLAUSIBLE_DOMAIN
 *
 * Semantic note: despite the name `_DOMAIN`, the value is the per-site script
 * ID hash that Plausible embeds in the script URL (not the literal domain).
 * When unset (local dev, CI, PR previews), returns null so no external script
 * loads and `window.plausible?.()` calls safely no-op.
 */
export function PlausibleScript() {
  const scriptId = process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN;
  if (!scriptId) return null;

  return (
    <>
      <Script
        src={`https://plausible.io/js/pa-${scriptId}.js`}
        strategy="afterInteractive"
      />
      <Script id="plausible-init" strategy="afterInteractive">
        {`window.plausible=window.plausible||function(){(plausible.q=plausible.q||[]).push(arguments)},plausible.init=plausible.init||function(i){plausible.o=i||{}};plausible.init()`}
      </Script>
    </>
  );
}
