// The one-column (phone) layout's media query: the same string the stylesheets use. A
// landscape phone is short rather than narrow, so it is one too.
export const PHONE_QUERY = "(max-width: 820px), (max-height: 520px)";
export const phone = matchMedia(PHONE_QUERY);
