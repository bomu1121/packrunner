import type { DeployProjectId, DeployTarget, DeployTargetInput } from '../types'

export interface DeployForm {
  id: string
  name: string
  projectId: DeployProjectId | ''
  host: string
  port: string
  username: string
  auth: 'password' | 'key'
  privateKeyPath: string
  remoteRoot: string
  zipPrefix: string
  postDeployScript: string
  hostKeyFingerprint: string
  password: string
  privateKeyPassphrase: string
}

export const EMPTY_FORM: DeployForm = {
  id: '',
  name: '',
  projectId: '',
  host: '',
  port: '22',
  username: 'root',
  auth: 'password',
  privateKeyPath: '',
  remoteRoot: '',
  zipPrefix: '',
  postDeployScript: '',
  hostKeyFingerprint: '',
  password: '',
  privateKeyPassphrase: '',
}

export function formFromTarget(target?: DeployTarget | null): DeployForm {
  if (!target) return { ...EMPTY_FORM }
  return {
    id: target.id,
    name: target.name,
    projectId: target.projectId === 'admin' || target.projectId === 'computing' || target.projectId === 'portal' ? target.projectId : '',
    host: target.host,
    port: String(target.port),
    username: target.username,
    auth: target.auth,
    privateKeyPath: target.privateKeyPath || '',
    remoteRoot: target.remoteRoot,
    zipPrefix: target.zipPrefix || '',
    postDeployScript: target.postDeployScript || '',
    hostKeyFingerprint: target.hostKeyFingerprint,
    password: '',
    privateKeyPassphrase: '',
  }
}

export function targetInput(form: DeployForm): DeployTargetInput {
  return {
    id: form.id || undefined,
    name: form.name.trim(),
    projectId: form.projectId || undefined,
    host: form.host.trim(),
    port: Number(form.port) || 22,
    username: form.username.trim(),
    auth: form.auth,
    privateKeyPath: form.auth === 'key' ? form.privateKeyPath.trim() : undefined,
    remoteRoot: form.remoteRoot.trim(),
    zipPrefix: form.projectId === 'computing' || form.projectId === 'portal' ? null : form.zipPrefix.trim() || null,
    postDeployScript: form.postDeployScript.trim() || undefined,
    hostKeyFingerprint: form.hostKeyFingerprint.trim(),
    password: form.password || undefined,
    privateKeyPassphrase: form.privateKeyPassphrase || undefined,
  }
}
