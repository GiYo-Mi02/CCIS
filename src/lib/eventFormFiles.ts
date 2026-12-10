import { supabase } from './supabase';

/** Files attached to registration forms. They are private: the server checks who is asking each time. */
export const MAX_FORM_FILE_BYTES = 4 * 1024 * 1024;
export const FORM_FILE_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';
const LONGEST_EDGE = 2000;

export interface FormFile { id: string; name: string }

async function authorization(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Your session has ended. Sign in again.');
  return { Authorization: `Bearer ${data.session.access_token}` };
}

async function failure(response: Response, fallback: string): Promise<Error> {
  const body = await response.json().catch(() => null) as { error?: { message?: string } } | null;
  return new Error(body?.error?.message ?? fallback);
}

/** Phone photos are far larger than anyone needs to read them, so they are made smaller first. */
async function shrinkImage(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This picture could not be read. Try a JPG or PNG.');
  }
  try {
    const scale = Math.min(1, LONGEST_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
    const context = canvas.getContext('2d');
    if (!context) return file;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    return blob && blob.size < file.size ? blob : file;
  } finally {
    bitmap.close();
  }
}

export async function uploadFormFile(eventId: string, questionId: string, file: File): Promise<FormFile> {
  const isPdf = file.type === 'application/pdf';
  if (!isPdf && !FORM_FILE_ACCEPT.split(',').includes(file.type)) throw new Error('Choose a PDF, JPG, PNG or WebP file.');
  const body = isPdf ? file : await shrinkImage(file);
  if (body.size > MAX_FORM_FILE_BYTES) throw new Error('This file is larger than 4 MB. Choose a smaller one.');

  const query = new URLSearchParams({ event: eventId, question: questionId, name: file.name.slice(0, 150) });
  const response = await fetch(`/api/event-forms/file?${query}`, {
    method: 'POST',
    headers: { ...await authorization(), 'Content-Type': 'application/octet-stream' },
    body,
  }).catch(() => { throw new Error('The file was not uploaded. Check your connection and try again.'); });
  if (!response.ok) throw await failure(response, 'The file was not uploaded. Try again.');
  const { data } = await response.json() as { data: { id: string } };
  return { id: data.id, name: file.name };
}

/** Lets go of a file before the form is sent. A leftover is cleaned up by the server the next day. */
export async function discardFormFile(id: string): Promise<void> {
  await fetch(`/api/event-forms/file?id=${encodeURIComponent(id)}`, { method: 'DELETE', headers: await authorization() }).catch(() => undefined);
}

export async function downloadFormFile(id: string, name: string): Promise<void> {
  const response = await fetch(`/api/event-forms/file?id=${encodeURIComponent(id)}`, { headers: await authorization() });
  if (!response.ok) throw await failure(response, 'The file could not be opened.');
  const url = URL.createObjectURL(await response.blob());
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
