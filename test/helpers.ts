import axios, {
  AxiosError,
  AxiosHeaders,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig
} from "axios";

export function jsonResponse<T>(
  config: InternalAxiosRequestConfig,
  data: T,
  status = 200
): AxiosResponse<T> {
  return {
    data,
    status,
    statusText: status >= 200 && status < 300 ? "OK" : "Error",
    headers: new AxiosHeaders(),
    config,
    request: {}
  };
}

export function pdfResponse(
  config: InternalAxiosRequestConfig,
  objects: Readonly<Record<string, unknown>>
): AxiosResponse {
  const bare = new URL(axios.getUri(config)).searchParams.has("download");
  return {
    ...jsonResponse(config, bare ? "%PDF-1.7\n%\uFFFD\uFFFD\uFFFD\uFFFD\n" : { objects }),
    headers: new AxiosHeaders({
      "content-type": bare ? "application/pdf; charset=UTF-8" : "application/json"
    })
  };
}

export function wireResponse(
  config: InternalAxiosRequestConfig,
  body: Uint8Array | object,
  headers: Readonly<Record<string, string>> = { "content-type": "application/json" },
  status = 200
): AxiosResponse {
  const bytes = body instanceof Uint8Array ? body : Buffer.from(JSON.stringify(body));
  return {
    ...jsonResponse(
      config,
      config.responseType === "arraybuffer" ? Buffer.from(bytes) : Buffer.from(bytes).toString(),
      status
    ),
    headers: new AxiosHeaders(headers)
  };
}

export function responseError(
  config: InternalAxiosRequestConfig,
  status: number,
  data: unknown
): AxiosError {
  const response = jsonResponse(config, data, status);
  return new AxiosError(
    `Request failed with status code ${status}`,
    AxiosError.ERR_BAD_RESPONSE,
    config,
    {},
    response
  );
}

export function adapter(
  handler: (config: InternalAxiosRequestConfig) => AxiosResponse | Promise<AxiosResponse>
): AxiosAdapter {
  return async (config) => handler(config);
}

export function requestJson(config: InternalAxiosRequestConfig): unknown {
  if (typeof config.data === "string") return JSON.parse(config.data) as unknown;
  return config.data;
}
