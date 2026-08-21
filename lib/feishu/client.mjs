const DEFAULT_API_ROOT = "https://open.feishu.cn/open-apis";

export class FeishuApiError extends Error {
  constructor(message, { status = 0, code = 0, details = null } = {}) {
    super(message);
    this.name = "FeishuApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function retryDelay(response, attempt) {
  const retryAfter = Number(response?.headers?.get("retry-after"));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return retryAfter * 1000;
  return Math.min(500 * (2 ** attempt), 4_000) + Math.floor(Math.random() * 250);
}

function formatByteLimit(bytes) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(bytes % (1024 * 1024) === 0 ? 0 : 1)} MB` : `${bytes} bytes`;
}

function buildUrl(apiRoot, pathname, query = {}) {
  const url = new URL(`${apiRoot.replace(/\/+$/, "")}/${String(pathname).replace(/^\/+/, "")}`);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      for (const item of value) url.searchParams.append(key, String(item));
    } else {
      url.searchParams.set(key, String(value));
    }
  }
  return url;
}

async function responseDetails(response) {
  if (isJsonResponse(response)) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }
  try {
    return { message: (await response.text()).slice(0, 500) };
  } catch {
    return null;
  }
}

function apiMessage(payload, fallback) {
  return payload?.msg || payload?.message || fallback;
}

function isJsonResponse(response) {
  const contentType = (response.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
  return contentType === "application/json" || contentType.endsWith("+json");
}

function fileTokenVariants(fileToken) {
  const token = String(fileToken);
  if (!token) return [];
  const encodedToken = encodeURIComponent(token);
  const lowerCaseEscapes = encodedToken.replace(/%[0-9A-F]{2}/g, (escape) => escape.toLowerCase());
  return [...new Set([token, encodedToken, lowerCaseEscapes])];
}

function redactFileToken(value, variants) {
  let redacted = String(value);
  for (const variant of variants) redacted = redacted.replaceAll(variant, "[file token hidden]");
  return redacted;
}

function redactFileTokenDetails(value, variants) {
  if (typeof value === "string") return redactFileToken(value, variants);
  if (Array.isArray(value)) return value.map((item) => redactFileTokenDetails(item, variants));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [
      redactFileToken(key, variants),
      redactFileTokenDetails(item, variants),
    ]));
  }
  return value;
}

function safeMediaError(error, fileToken) {
  const variants = fileTokenVariants(fileToken);
  const message = redactFileToken(error instanceof Error ? error.message : error, variants) || "无法下载飞书文档素材";
  if (error instanceof FeishuApiError) {
    return new FeishuApiError(message, {
      status: redactFileTokenDetails(error.status, variants),
      code: redactFileTokenDetails(error.code, variants),
      details: redactFileTokenDetails(error.details, variants),
    });
  }
  const safeError = new Error(message);
  safeError.name = redactFileToken(error?.name || "Error", variants);
  return safeError;
}

export function createFeishuClient({
  appId,
  appSecret,
  apiRoot = DEFAULT_API_ROOT,
  fetchImpl = globalThis.fetch,
  maxAttempts = 4,
} = {}) {
  if (!appId || !appSecret) throw new Error("缺少 FEISHU_APP_ID 或 FEISHU_APP_SECRET");
  if (typeof fetchImpl !== "function") throw new Error("当前 Node.js 运行时不支持 fetch");

  let tenantToken = "";

  async function authenticate() {
    const response = await fetchImpl(buildUrl(apiRoot, "auth/v3/tenant_access_token/internal"), {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
    });
    const payload = await responseDetails(response);
    if (!response.ok || payload?.code !== 0 || !payload?.tenant_access_token) {
      throw new FeishuApiError(apiMessage(payload, "无法获取飞书 tenant_access_token"), {
        status: response.status,
        code: payload?.code,
        details: payload,
      });
    }
    tenantToken = payload.tenant_access_token;
    return tenantToken;
  }

  async function authorizedFetch(pathname, { method = "GET", query, body, headers = {}, retryAuth = true } = {}) {
    if (!tenantToken) await authenticate();
    const url = buildUrl(apiRoot, pathname, query);
    let lastError;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      let response;
      try {
        response = await fetchImpl(url, {
          method,
          headers: {
            authorization: `Bearer ${tenantToken}`,
            ...(body === undefined ? {} : { "content-type": "application/json; charset=utf-8" }),
            ...headers,
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
      } catch (error) {
        lastError = error;
        if (attempt + 1 >= maxAttempts) throw error;
        await delay(Math.min(500 * (2 ** attempt), 4_000));
        continue;
      }

      if (response.status === 401 && retryAuth) {
        await authenticate();
        return authorizedFetch(pathname, { method, query, body, headers, retryAuth: false });
      }
      if ((response.status === 429 || response.status >= 500) && attempt + 1 < maxAttempts) {
        await response.body?.cancel().catch(() => {});
        await delay(retryDelay(response, attempt));
        continue;
      }
      return response;
    }

    throw lastError || new Error(`飞书请求失败：${pathname}`);
  }

  async function requestJson(pathname, options = {}) {
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const response = await authorizedFetch(pathname, options);
      const payload = await responseDetails(response);
      const rateLimited = [99991400, 1061045].includes(Number(payload?.code));
      if (rateLimited && attempt + 1 < maxAttempts) {
        await delay(retryDelay(response, attempt));
        continue;
      }
      if (!response.ok || payload?.code !== 0) {
        throw new FeishuApiError(apiMessage(payload, "飞书接口请求失败"), {
          status: response.status,
          code: payload?.code,
          details: payload,
        });
      }
      return payload.data ?? {};
    }
    throw new FeishuApiError("飞书接口在多次重试后仍然限流");
  }

  async function downloadMedia(fileToken, { documentId, maxBytes = 75 * 1024 * 1024 } = {}) {
    const pathname = `drive/v1/medias/${encodeURIComponent(fileToken)}/download`;
    let useDocumentContext = false;

    try {
      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        let response = await authorizedFetch(pathname, useDocumentContext ? {
          query: { extra: JSON.stringify({ doc_id: documentId, doc_type: "docx" }) },
        } : undefined);

        // Most Docx media downloads need no context. Some tenants return 403 unless
        // the document context is supplied, so retry that documented API parameter.
        if (response.status === 403 && documentId && !useDocumentContext) {
          await response.body?.cancel().catch(() => {});
          useDocumentContext = true;
          response = await authorizedFetch(pathname, {
            query: { extra: JSON.stringify({ doc_id: documentId, doc_type: "docx" }) },
          });
        }

        if (isJsonResponse(response)) {
          const details = await responseDetails(response);
          const rateLimited = [99991400, 1061045].includes(Number(details?.code));
          if (rateLimited && attempt + 1 < maxAttempts) {
            await delay(retryDelay(response, attempt));
            continue;
          }
          throw new FeishuApiError(apiMessage(details, "无法下载飞书文档素材"), {
            status: response.status,
            code: details?.code,
            details,
          });
        }

        if (!response.ok) {
          const details = await responseDetails(response);
          throw new FeishuApiError(apiMessage(details, "无法下载飞书文档素材"), {
            status: response.status,
            code: details?.code,
            details,
          });
        }

        const declaredSize = Number(response.headers.get("content-length"));
        if (Number.isFinite(declaredSize) && declaredSize > maxBytes) {
          await response.body?.cancel().catch(() => {});
          throw new Error(`飞书素材大小为 ${formatByteLimit(declaredSize)}，超过 ${formatByteLimit(maxBytes)} 上限`);
        }

        const chunks = [];
        let totalBytes = 0;
        if (!response.body) throw new Error("飞书素材响应没有可读取的内容");
        const reader = response.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          totalBytes += value.byteLength;
          if (totalBytes > maxBytes) {
            await reader.cancel().catch(() => {});
            throw new Error(`飞书素材超过 ${formatByteLimit(maxBytes)} 上限`);
          }
          chunks.push(value);
        }
        const bytes = new Uint8Array(totalBytes);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.byteLength;
        }
        return {
          bytes,
          contentType: (response.headers.get("content-type") || "application/octet-stream").split(";", 1)[0].trim().toLowerCase(),
          contentDisposition: response.headers.get("content-disposition") || "",
        };
      }
      throw new FeishuApiError("飞书素材接口在多次重试后仍然限流");
    } catch (error) {
      throw safeMediaError(error, fileToken);
    }
  }

  return { authenticate, requestJson, downloadMedia };
}

export { buildUrl };
