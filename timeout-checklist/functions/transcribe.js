// Cloudflare Pages Function: /transcribe
// 這支會接收前端的 multipart/form-data(audio)，轉送到 OpenAI STT，回傳文字
export const onRequestOptions = () =>
  new Response(null, {
    headers: corsHeaders(),
  });

export const onRequestPost = async ({ request, env }) => {
  try {
    const contentType = request.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      return new Response("expect multipart/form-data", {
        status: 400,
        headers: corsHeaders(),
      });
    }

    const form = await request.formData();
    const audioFile = form.get("audio");
    if (!audioFile) {
      return new Response("audio missing", { status: 400, headers: corsHeaders() });
    }

    // 轉送到 OpenAI
    const fd = new FormData();
    fd.append("model", "gpt-4o-mini-transcribe"); // 或 'whisper-1'
    // 不管你的前端是 webm 或 wav，Workers 都能轉送
    fd.append("file", audioFile, audioFile.name || "recording.webm");

    const resp = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}` },
      body: fd,
    });

    if (!resp.ok) {
      const t = await resp.text();
      return new Response(`OpenAI error: ${t}`, { status: 500, headers: corsHeaders() });
    }

    const data = await resp.json(); // { text: "..." }
    return new Response(JSON.stringify({ text: data.text || "" }), {
      status: 200,
      headers: { "content-type": "application/json", ...corsHeaders() },
    });
  } catch (e) {
    return new Response("Server error: " + e.message, { status: 500, headers: corsHeaders() });
  }
};

function corsHeaders() {
  // 與前端同網域時其實不必 CORS；保險起見仍放寬
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}
