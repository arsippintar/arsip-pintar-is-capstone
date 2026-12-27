/**
 * @api/authClient
 *
 * Instance axios khusus untuk endpoint login/register/forgot/reset.
 * TIDAK pasang interceptor 401/refresh supaya response 401 dari
 * `login`/`register` sampai ke caller apa adanya (bukan trigger
 * session-expired handler).
 */

import axios, { type AxiosInstance } from "axios"
import { API_BASE_URL, BACKEND_CONFIG } from "./config"

export const authApi: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
  timeout: BACKEND_CONFIG.MAIN_API.timeout,
})
