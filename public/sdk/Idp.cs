#nullable enable
using System;
using System.Collections.Generic;
using System.IO;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

// .NET 8+. Reuse the client and dispose it at shutdown.
public sealed class Idp : IDisposable
{
    private readonly HttpClient http = new(new HttpClientHandler { AllowAutoRedirect=false, UseProxy=false });
    public Idp(string token, int port=8788)
    {
        if (string.IsNullOrWhiteSpace(token) || port is <1 or >65535) throw new ArgumentException("Check token and port");
        http.BaseAddress = new Uri($"http://127.0.0.1:{port}/v1/");
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer",token);
        http.Timeout = TimeSpan.FromSeconds(60);
    }
    public void Dispose() => http.Dispose();
    private static string Job(string id) => "jobs/" + Guid.ParseExact(id,"D");
    private async Task<JsonElement> Call(string path, HttpMethod? method=null, HttpContent? body=null,
        Dictionary<string,string>? headers=null, CancellationToken ct=default)
    {
        using var request = new HttpRequestMessage(method ?? HttpMethod.Get,path) { Content=body };
        if (headers != null) foreach (var (name,value) in headers) request.Headers.Add(name,value);
        using var response = await http.SendAsync(request,ct);
        if (!response.IsSuccessStatusCode) {
            var error=JsonSerializer.Deserialize<JsonElement>(await response.Content.ReadAsStringAsync(ct));
            throw new HttpRequestException($"IDP HTTP {(int)response.StatusCode} {error.GetProperty("error").GetString()}",null,response.StatusCode);
        }
        return JsonSerializer.Deserialize<JsonElement>(await response.Content.ReadAsStringAsync(ct));
    }
    private async Task<JsonElement> Upload(string route,string path,string key,Dictionary<string,string> options)
    {
        if (string.IsNullOrWhiteSpace(key)) throw new ArgumentException("Missing idempotency key");
        using var body = new MultipartFormDataContent();
        var headers = new Dictionary<string,string> { ["Idempotency-Key"]=key };
        foreach (var (name,value) in options)
        {
            if (name=="model" || name=="provider") headers.Add("X-"+name,value);
            else if (name is "mode" or "layout" or "profile" or "retries" or "budget_usd")
                body.Add(new StringContent(value),"\""+name+"\"");
            else throw new ArgumentException("Unknown option");
        }
        var mime=Path.GetExtension(path).ToLowerInvariant() switch {
            ".pdf"=>"application/pdf", ".jpg" or ".jpeg"=>"image/jpeg",
            ".png"=>"image/png", ".webp"=>"image/webp", _=>throw new ArgumentException("Unknown file type")
        };
        var file=new ByteArrayContent(await File.ReadAllBytesAsync(path));
        file.Headers.ContentType=new MediaTypeHeaderValue(mime);
        // Quoted form-data parameters work with Node's multipart parser.
        string filename=Path.GetFileName(path);
        if (filename.IndexOfAny(new[]{'"','\r','\n','\\'})>=0) throw new ArgumentException("Invalid file name");
        file.Headers.ContentDisposition=new ContentDispositionHeaderValue("form-data") {
            Name="\"file\"", FileName="\""+filename+"\""
        };
        body.Add(file);
        return await Call(route,HttpMethod.Post,body,headers);
    }
    public Task<JsonElement> Submit(string path,string key,Dictionary<string,string>? options=null)
    {
        var fields=options==null ? new Dictionary<string,string>() : new Dictionary<string,string>(options);
        fields.TryAdd("mode",fields.ContainsKey("profile")?"targeted":"auto");
        return Upload("extract",path,key,fields);
    }
    public Task<JsonElement> Health() => Call("health");
    public Task<JsonElement> Capabilities() => Call("capabilities");
    public Task<JsonElement> Jobs(int offset=0) => Call($"jobs?offset={offset}");
    public Task<JsonElement> Get(string id) => Call(Job(id));
    public Task<JsonElement> Cancel(string id) => Call(Job(id),HttpMethod.Delete);
    public Task<JsonElement> Retry(string id,string path,string key) => Upload(Job(id)+"/retry",path,key,new());
    public Task<JsonElement> Redeliver(string id) => Call(Job(id)+"/webhook",HttpMethod.Post);
    public Task<JsonElement> PreviewErp(string id) => Call(Job(id)+"/erp");
    public Task<JsonElement> SendErp(string id,string preview)
    {
        if (!Regex.IsMatch(preview,@"\A[0-9a-f]{64}\z")) throw new ArgumentException("Expected reviewed preview ID");
        return Call(Job(id)+"/erp",HttpMethod.Post,null,new() { ["If-Match"]="\""+preview+"\"" });
    }
    public async Task<JsonElement> Wait(string id,TimeSpan timeout)
    {
        using var stop=new CancellationTokenSource(timeout);
        while (true)
        {
            var data=await Call(Job(id),ct:stop.Token);
            if (data.GetProperty("status").GetString() is not ("queued" or "running")) return data;
            await Task.Delay(1000,stop.Token);
        }
    }
}
