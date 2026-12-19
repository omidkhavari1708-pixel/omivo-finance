import { strToU8, zipSync } from 'fflate';

type Cell = string | number;
interface Worksheet {
  name: string;
  rows: Cell[][];
  widths: number[];
  header?: boolean;
}
const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const documentNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const sheetNs = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relationNs = 'http://schemas.openxmlformats.org/package/2006/relationships';
const xml = (value: string) => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');

export function spreadsheet(sheets: Worksheet[]) {
  const part = (inner: string) => strToU8(declaration + inner);
  const files: Record<string, Uint8Array> = {};
  const paths = sheets.map((_, index) => 'worksheets/sheet' + (index + 1) + '.xml');
  files['[Content_Types].xml'] = part(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${paths.map(path => `<Override PartName="/xl/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}
  </Types>`);
  files['_rels/.rels'] = part(`<Relationships xmlns="${relationNs}"><Relationship Id="rId1" Type="${documentNs}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  files['xl/workbook.xml'] = part(`<workbook xmlns="${sheetNs}" xmlns:r="${documentNs}"><bookViews><workbookView/></bookViews><sheets>
  ${sheets.map((sheet, index) => `<sheet name="${xml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('')}
  </sheets></workbook>`);
  files['xl/_rels/workbook.xml.rels'] = part(`<Relationships xmlns="${relationNs}">
  ${paths.map((path, index) => `<Relationship Id="rId${index + 1}" Type="${documentNs}/worksheet" Target="${path}"/>`).join('')}
  <Relationship Id="rId${paths.length + 1}" Type="${documentNs}/styles" Target="styles.xml"/></Relationships>`);
  files['xl/styles.xml'] = part(`<styleSheet xmlns="${sheetNs}">
  <fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Arial"/></font></fonts>
  <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF49358B"/><bgColor indexed="64"/></patternFill></fill></fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
  <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
  sheets.forEach((sheet, index) => {
    const rows = sheet.rows.map((row, i) => {
      const rowNumber = i + 1;
      const cells = row.map((value, col) => {
        const coordinate = String.fromCharCode(65 + col) + rowNumber;
        if (typeof value === 'number') return `<c r="${coordinate}" s="1"><v>${value}</v></c>`;
        return `<c r="${coordinate}" t="inlineStr"${sheet.header && !i ? ' s="2"' : ''}><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
      }).join('');
      return `<row r="${rowNumber}">${cells}</row>`;
    }).join('');
    files['xl/' + paths[index]] = part(`<worksheet xmlns="${sheetNs}"><sheetViews><sheetView workbookViewId="0" rightToLeft="1">
    ${sheet.header ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ''}
    </sheetView></sheetViews><cols>${sheet.widths.map((width, column) => `<col min="${column + 1}" max="${column + 1}" width="${width}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData></worksheet>`);
  });
  return new Blob([new Uint8Array(zipSync(files))], { type: mime });
}
