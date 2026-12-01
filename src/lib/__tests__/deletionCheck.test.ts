import { buildDeletionCheckXml, parseDeletionCheck } from '../deletionCheck';

describe('deletionCheck', () => {
  it('builds the check request Eclipse sends, escaping the URIs', () => {
    expect(buildDeletionCheckXml(['/sap/bc/adt/packages/zpkg', '/x?a=1&b=2'])).toBe(
      '<?xml version="1.0" encoding="UTF-8"?><del:checkRequest xmlns:del="http://www.sap.com/adt/deletion" xmlns:adtcore="http://www.sap.com/adt/core">'
      + '<del:object adtcore:uri="/sap/bc/adt/packages/zpkg"/><del:object adtcore:uri="/x?a=1&amp;b=2"/></del:checkRequest>');
  });

  it('reads deletability, the locking request and messages per object', () => {
    const xml = '<del:checkResponse xmlns:del="http://www.sap.com/adt/deletion" xmlns:adtcore="http://www.sap.com/adt/core">'
      + '<del:object adtcore:uri="/sap/bc/adt/packages/zpkg" adtcore:name="ZPKG" del:isDeletable="false" del:externalStrongReferences="0">'
      + '<del:lockingTransport><del:recording>true</del:recording><del:trkorr>ABCK900001</del:trkorr></del:lockingTransport>'
      + '<del:messages><del:message del:type="E"><del:shortText>Package ZPKG still contains objects &amp; subpackages</del:shortText></del:message></del:messages>'
      + '</del:object><del:object adtcore:uri="/sap/bc/adt/packages/zok" del:isDeletable="true"/></del:checkResponse>';
    expect(parseDeletionCheck(xml)).toEqual([
      { uri: '/sap/bc/adt/packages/zpkg', name: 'ZPKG', isDeletable: 'false', externalStrongReferences: '0', lockingTransport: 'ABCK900001',
        messages: ['Package ZPKG still contains objects & subpackages'], messageDetails: [{ type: 'E' }] },
      { uri: '/sap/bc/adt/packages/zok', isDeletable: 'true' }
    ]);
  });
});
