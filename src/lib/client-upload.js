export async function uploadMedia(file, purpose = 'post') {
  if (!file) throw new Error('Aucun fichier sélectionné.');
  const prep = await fetch('/api/media/upload-url', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ purpose, fileName: file.name, mimeType: file.type, sizeBytes: file.size }),
  });
  const prepData = await prep.json();
  if (!prep.ok || !prepData.ok) throw new Error(prepData.error || 'Préparation du fichier impossible.');
  const transfer = await fetch(prepData.upload.url, {
    method: 'PUT', headers: { 'Content-Type': file.type }, body: file,
  });
  if (!transfer.ok) throw new Error('Le stockage a refusé le fichier. Vérifie le CORS du bucket.');
  const confirm = await fetch(`/api/media/${prepData.media.id}/complete`, { method: 'POST' });
  const confirmed = await confirm.json();
  if (!confirm.ok || !confirmed.ok) throw new Error(confirmed.error || 'Confirmation du fichier impossible.');
  return confirmed.media;
}
