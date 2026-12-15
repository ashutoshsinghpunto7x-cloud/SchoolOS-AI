/** Body parameters for a Meta template, in {{1}}, {{2}}… order. Meta rejects
 *  a send whose text parameter is empty, so a missing value becomes '-', and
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
    const text = String(value ?? '').trim();
    return { type: 'text', text: text || '-' };
  });
}
