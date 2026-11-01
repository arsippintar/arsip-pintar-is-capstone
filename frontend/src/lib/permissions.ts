/**
 * @lib/permissions
 *
 * Utilitas pembacaan role dari JWT access token yang disimpan FE-managed
 * cookie. Backend tidak expose endpoint "my roles", sehingga FE cukup
 * decode payload JWT (sama seperti yang dilakukan UserPage.tsx). Untuk
 * produksi, idealnya backend punya endpoint /api/users/me/roles dan FE
 * berhenti decode JWT.
 *
 * Hanya dipakai untuk:
 *   - Visibility menu sidebar (mis. sembunyikan /admin dari non-SysAdmin).
 *   - Guard ringan di FE; backend OPA tetap authoritative.
 */

import { AUTH_COOKIE, readCookie } from "@/lib/cookies"

const KEYCLOAK_DEFAULT_ROLES = new Set([
  "offline_access",
  "uma_authorization",
  "default-roles-sinf-uinsa",
])

function safeAtob(s: string): string {
  // JWT base64url → base64
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/")
  // Padding.
  const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4))
  return atob(b64 + pad)
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".")
    if (parts.length < 2) return null
    const json = safeAtob(parts[1])
    return JSON.parse(decodeURIComponent(escape(json))) as Record<string, unknown>
  } catch {
    return null
  }
}

export interface AuthRoles {
  /** Role dari klaim `groups` Keycloak (dipakai FE). */
  groups: string[]
  /** Role bawaan Keycloak dari `realm_access.roles`. */
  realmRoles: string[]
  /** Gabungan unik groups + realmRoles (default-role sudah difilter). */
  all: string[]
}

export function readAuthRoles(): AuthRoles {
  if (typeof document === "undefined") {
    return { groups: [], realmRoles: [], all: [] }
  }
  const token = readCookie(AUTH_COOKIE.accessToken)
  if (!token) return { groups: [], realmRoles: [], all: [] }

  const payload = decodeJwtPayload(token)
  if (!payload) return { groups: [], realmRoles: [], all: [] }

  const groups = Array.isArray(payload.groups)
    ? (payload.groups as unknown[]).filter((s): s is string => typeof s === "string")
    : []

  const rawRealm = payload.realm_access
  const realmRoles = rawRealm && Array.isArray((rawRealm as { roles?: unknown[] }).roles)
    ? ((rawRealm as { roles: unknown[] }).roles as unknown[]).filter(
        (s): s is string => typeof s === "string" && !KEYCLOAK_DEFAULT_ROLES.has(s),
      )
    : []

  const set = new Set<string>([...groups, ...realmRoles])
  return { groups, realmRoles, all: Array.from(set) }
}

/** Cek apakah user punya salah satu role (cek prefix `/` opsional). */
export function hasAnyRole(userRoles: string[], required: string[]): boolean {
  const norm = (r: string) => r.replace(/^\//, "")
  const have = new Set(userRoles.map(norm))
  return required.some((r) => have.has(norm(r)))
}

/** Cek apakah user punya role SysAdmin / admin / sinf-admin. */
export function isSysAdmin(userRoles: string[]): boolean {
  return hasAnyRole(userRoles, [
    "SINF_Role_SysAdmin",
    "admin",
    "sinf-admin",
  ])
}

/** Cek apakah user punya role KetuaProdi. */
export function isKetuaProdi(userRoles: string[]): boolean {
  return hasAnyRole(userRoles, ["SINF_Role_KetuaProdi"])
}

/** Cek apakah user punya role KetuaLaboratorium. */
export function isKetuaLaboratorium(userRoles: string[]): boolean {
  return hasAnyRole(userRoles, ["SINF_Role_KetuaLaboratorium"])
}

/**
 * Apakah user boleh masuk ke halaman approval?
 *   - SysAdmin → boleh (lihat semua)
 *   - KetuaProdi → boleh (lihat pengajuan untuk role2 yang approver_role_id-nya KetuaProdi)
 *   - KetuaLab → boleh (sama, tapi untuk role2 lab)
 */
export function canAccessApprovals(userRoles: string[]): boolean {
  return (
    isSysAdmin(userRoles) ||
    isKetuaProdi(userRoles) ||
    isKetuaLaboratorium(userRoles)
  )
}

/**
 * Mengembalikan label scope approver user saat ini — untuk ditampilkan
 * di header halaman (mis. "Anda login sebagai Admin (lihat semua)").
 */
export function describeApproverScope(userRoles: string[]): {
  label: string
  scope: "admin" | "ketua_prodi" | "ketua_lab" | "none"
} {
  if (isSysAdmin(userRoles)) {
    return { label: "Admin (semua pengajuan)", scope: "admin" }
  }
  if (isKetuaProdi(userRoles)) {
    return { label: "Ketua Program Studi", scope: "ketua_prodi" }
  }
  if (isKetuaLaboratorium(userRoles)) {
    return { label: "Ketua Laboratorium", scope: "ketua_lab" }
  }
  return { label: "Tanpa scope", scope: "none" }
}

/**
 * Scope management halaman /admin/users dan /manage/users.
 * Backend resolver (lihat backend/app/modules/users/management_router.py)
 * tetap authoritative — helper FE ini hanya untuk label/guard ringan.
 */
export function describeManagementScope(userRoles: string[]): {
  label: string
  scope: "admin" | "ketua_prodi" | "ketua_lab" | "none"
} {
  return describeApproverScope(userRoles)
}

/** Apakah user boleh membuka halaman manajemen pengguna? */
export function canAccessUserManagement(userRoles: string[]): boolean {
  return (
    isSysAdmin(userRoles) ||
    isKetuaProdi(userRoles) ||
    isKetuaLaboratorium(userRoles)
  )
}
