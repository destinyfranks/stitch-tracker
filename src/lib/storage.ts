import { createStore, del, entries, get, set } from 'idb-keyval';
import type { Project } from './types';

// IndexedDB works the same in browsers and inside the Electron shell.
const store = createStore('stitch-tracker', 'kv');

export async function listProjects(): Promise<Project[]> {
  const all = await entries<string, any>(store);
  return all
    .filter(([k]) => String(k).startsWith('project:'))
    .map(([, v]) => v as Project)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export const getProject = (id: string) => get<Project>(`project:${id}`, store);
export const saveProject = (p: Project) => set(`project:${p.id}`, { ...p, updatedAt: Date.now() }, store);
export const savePdf = (id: string, bytes: Uint8Array) => set(`pdf:${id}`, bytes, store);
export const getPdf = (id: string) => get<Uint8Array>(`pdf:${id}`, store);
export async function deleteProject(id: string) {
  await del(`project:${id}`, store);
  await del(`pdf:${id}`, store);
}
