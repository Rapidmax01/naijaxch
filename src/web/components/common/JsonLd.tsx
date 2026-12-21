/**
 * Renders a JSON-LD structured-data block. Server component — pure output.
 *
 * The `<` escape prevents any string value from breaking out of the <script>
 * (standard JSON-LD XSS guard). Data must be plain, computed values only (G1);
 * we keep volatile market figures out of structured data (evergreen + G3).
 */

export function JsonLd({ data }: { data: Record<string, unknown> }) {
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />
  );
}
