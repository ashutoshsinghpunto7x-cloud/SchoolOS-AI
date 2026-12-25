/** Body parameters for a Meta template, in {{1}}, {{2}}… order. Meta rejects
 *  a send whose text parameter is empty, so a missing value becomes '-', and
 *  line breaks are flattened (Meta rejects those too), and
 *  `class_section` is derived from class + section when not passed directly. */
export function templateBodyParams(
  paramKeys: string[],
  templateData: Record<string, string | number | undefined>,
): Array<{ type: 'text'; text: string }> {
  return paramKeys.map((key) => {
    let value = templateData[key];
    if ((value === undefined || value === '') && key === 'class_section' && templateData.class) {
      value = templateData.section ? `${templateData.class} - ${templateData.section}` : String(templateData.class);
    }
    const text = singleLine(String(value ?? ''));
    return { type: 'text', text: text || '-' };
  });
}

/** Meta rejects a parameter holding a newline, a tab or more than four spaces
 *  in a row. Each typed line becomes a sentence, so lines don't run together. */
function singleLine(value: string): string {
  return value
    .split(/[\r\n\u2028\u2029]+/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .reduce((out, line) => (out ? `${out}${/[.,:;!?।–-]$/.test(out) ? ' ' : '. '}${line}` : line), '');
}
