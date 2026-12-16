"""Local IDP client for Python 3.10+. No third-party dependencies."""
import http.client
import json
import mimetypes
from pathlib import Path
import re
import time
from uuid import UUID, uuid4


def _job(job_id):
    return "jobs/" + str(UUID(job_id))


class Idp:
    def __init__(self, token, port=8788):
        if not token.strip() or type(port) is not int or not 0 < port < 65536:
            raise ValueError("Check token and port")
        self._token, self._port = token, port

    def _call(self, path, method="GET", body=None, headers=None, timeout=60):
        conn = http.client.HTTPConnection("127.0.0.1", self._port, timeout=timeout)
        try:
            conn.request(method, "/v1/" + path, body,
                         {**(headers or {}), "Authorization": "Bearer " + self._token})
            response = conn.getresponse()
            if not 200 <= response.status < 300:
                raise RuntimeError(f"IDP HTTP {response.status}")
            return json.loads(response.read())
        finally:
            conn.close()

    def _upload(self, route, path, key, fields, provider=None, model=None):
        path = Path(path)
        if not key.strip() or re.search(r'["\r\n\\]', path.name):
            raise ValueError("Check file and idempotency key")
        boundary = uuid4().hex
        headers = {"Content-Type": "multipart/form-data; boundary=" + boundary,
                   "Idempotency-Key": key}
        if provider:
            headers["X-Provider"] = provider
        if model:
            headers["X-Model"] = model
        chunks = []
        for name, value in fields.items():
            if value is None:
                continue
            if name in ("profile", "layout"):
                value = json.dumps(value)
            chunks.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode())
        mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        chunks.extend([f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{path.name}"\r\nContent-Type: {mime}\r\n\r\n'.encode(),
                       path.read_bytes(), f'\r\n--{boundary}--\r\n'.encode()])
        return self._call(route, "POST", b"".join(chunks), headers)

    def submit(self, path, key, *, provider=None, model=None, mode=None,
               profile=None, layout=None, retries=0, budget_usd=None):
        fields = dict(mode=mode or ("targeted" if profile is not None else "auto"),
                      profile=profile, layout=layout, retries=retries, budget_usd=budget_usd)
        return self._upload("extract", path, key, fields, provider, model)

    def health(self):
        return self._call("health")

    def capabilities(self):
        return self._call("capabilities")

    def jobs(self, offset=0):
        return self._call("jobs?offset=" + str(int(offset)))

    def get(self, job_id):
        return self._call(_job(job_id))

    def cancel(self, job_id):
        return self._call(_job(job_id), "DELETE")

    def retry(self, job_id, path, key):
        return self._upload(_job(job_id) + "/retry", path, key, {})

    def redeliver(self, job_id):
        return self._call(_job(job_id) + "/webhook", "POST")

    def preview_erp(self, job_id):
        return self._call(_job(job_id) + "/erp")

    def send_erp(self, job_id, preview):
        if not re.fullmatch("[0-9a-f]{64}", preview):
            raise ValueError("Expected reviewed preview ID")
        return self._call(_job(job_id) + "/erp", "POST", headers={"If-Match": f'"{preview}"'})

    def wait(self, job_id, timeout=310):
        until = time.monotonic() + timeout
        while (remaining := until - time.monotonic()) > 0:
            result = self._call(_job(job_id), timeout=min(60, remaining))
            if result["status"] not in ("queued", "running"):
                return result
            time.sleep(min(1, remaining))
        raise TimeoutError("IDP job still pending")
