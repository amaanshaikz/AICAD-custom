"use client";

/** Tells the sidebar to reload the chat list (after a new chat, rename or retitle). */
export function chatsChanged() {
  window.dispatchEvent(new Event("chats:changed"));
}
