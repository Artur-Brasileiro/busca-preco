// Avisos no WhatsApp pelo CallMeBot (grátis). Configure WHATSAPP_NUMERO e CALLMEBOT_APIKEY nos segredos.
export async function enviarWhatsApp(texto) {
  const phone = process.env.WHATSAPP_NUMERO;
  const apikey = process.env.CALLMEBOT_APIKEY;
  if (!phone || !apikey) {
    console.log("WhatsApp não configurado (WHATSAPP_NUMERO / CALLMEBOT_APIKEY).");
    return false;
  }
  const resp = await fetch(`https://api.callmebot.com/whatsapp.php?${new URLSearchParams({ phone, text: texto, apikey })}`);
  console.log("CallMeBot respondeu", resp.status);
  return resp.ok;
}
