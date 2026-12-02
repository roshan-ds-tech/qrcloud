import { AtSign, Contact, Link2, MessageSquareText, Phone, Type, Wifi } from "lucide-react";

// Each QR type: its label, icon, a one-line explanation, and the form fields
// (names match the API validator in common/validators.py).
export const QR_TYPES = {
  url: {
    label: "Link", icon: Link2, blurb: "Open a website",
    fields: [{ name: "url", label: "Web address", type: "url", required: true, placeholder: "https://" }],
    sample: { url: "https://qrcloud-six.vercel.app" },
  },
  wifi: {
    label: "Wi-Fi", icon: Wifi, blurb: "Join a network without typing the password",
    fields: [
      { name: "ssid", label: "Network name", required: true, placeholder: "Studio-5G" },
      { name: "password", label: "Password", placeholder: "At least 8 characters" },
      { name: "security", label: "Security", options: [["WPA", "WPA / WPA2"], ["WEP", "WEP"], ["nopass", "None (open)"]] },
      { name: "hidden", label: "Hidden network", type: "checkbox" },
    ],
    sample: { ssid: "Studio-5G", password: "sunflower42", security: "WPA" },
  },
  vcard: {
    label: "Contact", icon: Contact, blurb: "Save a contact card to the phone",
    fields: [
      { name: "first_name", label: "First name", placeholder: "Asha", half: true },
      { name: "last_name", label: "Last name", placeholder: "Rao", half: true },
      { name: "phone", label: "Phone", type: "tel", placeholder: "+919876543210", half: true },
      { name: "email", label: "E-mail", type: "email", placeholder: "asha@studio.in", half: true },
      { name: "org", label: "Organisation", placeholder: "Studio Rao", half: true },
      { name: "job_title", label: "Job title", placeholder: "Designer", half: true },
      { name: "url", label: "Website", type: "url", placeholder: "https://" },
    ],
    sample: { first_name: "Asha", last_name: "Rao", phone: "+919876543210", org: "Studio Rao" },
  },
  text: {
    label: "Text", icon: Type, blurb: "Show a short note",
    fields: [{ name: "text", label: "Text", multiline: true, required: true, placeholder: "Table 12 — ask for the tasting menu" }],
    sample: { text: "Table 12 — ask for the tasting menu" },
  },
  email: {
    label: "E-mail", icon: AtSign, blurb: "Start an e-mail with the subject filled in",
    fields: [
      { name: "to", label: "To", type: "email", required: true, placeholder: "hello@studio.in" },
      { name: "subject", label: "Subject", placeholder: "Booking enquiry" },
      { name: "body", label: "Message", multiline: true },
    ],
    sample: { to: "hello@studio.in", subject: "Booking enquiry" },
  },
  sms: {
    label: "SMS", icon: MessageSquareText, blurb: "Open a text message, ready to send",
    fields: [
      { name: "number", label: "Phone number", type: "tel", required: true, placeholder: "+919876543210" },
      { name: "message", label: "Message", multiline: true, placeholder: "RSVP YES" },
    ],
    sample: { number: "+919876543210", message: "RSVP YES" },
  },
  phone: {
    label: "Phone", icon: Phone, blurb: "Call a number with one tap",
    fields: [{ name: "number", label: "Phone number", type: "tel", required: true, placeholder: "+919876543210" }],
    sample: { number: "+919876543210" },
  },
};

export const typeLabel = (t) => QR_TYPES[t]?.label ?? t;
