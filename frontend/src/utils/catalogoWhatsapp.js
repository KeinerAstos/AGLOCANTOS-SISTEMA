export function normalizarWhatsapp(value) {
  const digits = String(value || "").replace(/\D/g, "");

  if (!digits) return "";
  if (digits.startsWith("57")) return digits;
  if (digits.length === 10) return `57${digits}`;

  return digits;
}

export function whatsappUrl(number, message) {
  const normalized = normalizarWhatsapp(number);
  if (!normalized) return "";

  return `https://wa.me/${normalized}?text=${encodeURIComponent(message || "Hola, quiero información sobre los muebles de AGLOCANTOS.")}`;
}
