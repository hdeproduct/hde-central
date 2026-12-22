function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('HDe Central')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** PWA transport. Body is text/plain JSON to avoid a CORS preflight. */
function doPost(e) {
  var body = (e && e.postData && e.postData.contents) || '';
  return ContentService.createTextOutput(apiDispatch(body)).setMimeType(ContentService.MimeType.JSON);
}
