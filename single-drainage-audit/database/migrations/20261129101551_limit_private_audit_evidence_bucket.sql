update storage.buckets
set file_size_limit = 26214400,
    allowed_mime_types = array[
      'application/vnd.google-earth.kml+xml',
      'application/vnd.google-earth.kmz',
      'application/zip',
      'application/xml',
      'text/xml',
      'application/json',
      'text/csv',
      'text/plain',
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ]
where id = 'audit-evidence';
