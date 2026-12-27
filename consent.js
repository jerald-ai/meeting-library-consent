import {
  authorizationId, friendlyError, isClaude, looksLikeEmail, redirectHost, returnUrl, tokenFromLink,
} from "./consent-lib.js";

const SUPABASE_URL = "https://kfoixcqdvxesxtnkmedo.supabase.co";
const SUPABASE_KEY = "sb_publishable_BOEZlDkG0mouaeeOopkPzw_YBLvG_XF";

const app = document.getElementById("app");
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const k of kids) e.append(k);
  return e;
};
const show = (...kids) => app.replaceChildren(el("div", { class: "card" }, ...kids));
const errorLine = (msg) => el("p", { class: "error" }, msg);

// Read before the Supabase client consumes it: did we just arrive from an email link?
const arrivedFromEmail = /access_token=/.test(location.hash);

// "implicit": the email link carries the sign-in itself, so it works in whichever
// browser or device opens it (PKCE would need the same browser that asked).
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { flowType: "implicit", detectSessionInUrl: true, persistSession: true },
});

const id = authorizationId(location.href);

async function main() {
  if (!id) {
    show(
      el("h1", {}, "Meetingale"),
      el("p", {}, "This page lets you approve Claude's access to your meetings."),
      el("p", { class: "muted" }, "Open it from Claude: Settings › Connectors › Meeting Library › Connect."),
    );
    return;
  }
  const { data: { session }, error } = await db.auth.getSession();
  const fromLink = new URLSearchParams(location.hash.slice(1));
  if (!session && fromLink.get("error_code") === "otp_expired") {
    return signIn("That sign-in link was already used or has expired. Sign in with your password instead.");
  }
  if (!session) return signIn(error ? `Sign-in failed: ${error.message}` : undefined);
  // The email link points back at the request that was open when the email was asked for,
  // which may be outdated by now. Never approve that one: send the user back to Claude.
  if (arrivedFromEmail) return signedIn(session);
  return consent(session);
}

function signedIn(session) {
  show(
    el("h1", {}, "You're signed in on this browser"),
    el("p", {}, `Signed in as ${session.user.email}.`),
    el(
      "p",
      {},
      "Now go back to Claude and click ",
      el("strong", {}, "Connect"),
      " once more, in this same browser. You'll then see the Allow button directly, without another email.",
    ),
    el("p", { class: "muted" }, "You can close this tab."),
  );
}

function signIn(message) {
  const email = el("input", {
    type: "email", name: "email", autocomplete: "username", placeholder: "Your email address", "aria-label": "Email",
  });
  const password = el("input", {
    type: "password", name: "password", autocomplete: "current-password", placeholder: "Password", "aria-label": "Password",
  });
  const submit = el("button", { class: "primary", type: "submit" }, "Sign in");
  const status = el("p", { role: "status" });
  const say = (text, bad) => {
    status.className = bad ? "error" : "";
    status.textContent = text;
  };
  // Signed in right here, so the request of this page is the current one: go on to Allow.
  const attempt = async (button, action) => {
    button.disabled = true;
    say("Signing in…");
    try {
      const { data, error } = await action();
      if (error) return say(friendlyError(error), true);
      await consent(data.session);
    } catch (e) {
      say(friendlyError(e), true);
    } finally {
      button.disabled = false;
    }
  };

  const form = el("form", {
    class: "stack",
    onsubmit: (e) => {
      e.preventDefault();
      if (!looksLikeEmail(email.value)) return say("Please enter a valid email address.", true);
      if (!password.value) return say("Please enter your password.", true);
      return attempt(submit, () =>
        db.auth.signInWithPassword({ email: email.value.trim(), password: password.value }));
    },
  }, email, password, submit);

  const send = el("button", { type: "button" }, "Email me a sign-in link");
  send.addEventListener("click", async () => {
    if (!looksLikeEmail(email.value)) return say("Enter your email address above first.", true);
    send.disabled = true;
    say("Sending…");
    const { error } = await db.auth
      .signInWithOtp({
        email: email.value.trim(),
        options: { shouldCreateUser: false, emailRedirectTo: returnUrl(location.href, id) },
      })
      .catch((e) => ({ error: e }));
    send.disabled = false;
    if (error) return say(friendlyError(error), true);
    say("Email sent. Copy its link and paste it above: don't click it.");
  });
  const link = el("input", {
    type: "text", autocomplete: "off", placeholder: "Paste the sign-in link", "aria-label": "Sign-in link",
  });
  const go = el("button", { class: "primary", type: "submit" }, "Continue");
  const linkForm = el("form", {
    class: "row",
    onsubmit: (e) => {
      e.preventDefault();
      const token = tokenFromLink(link.value, SUPABASE_URL);
      if (!token) {
        return say("This isn't a sign-in link sent by this page. Copy the whole link from the newest email.", true);
      }
      return attempt(go, () => db.auth.verifyOtp({ token_hash: token, type: "email" }));
    },
  }, link, go);
  const byEmail = el(
    "details",
    {},
    el("summary", {}, "No password, or forgotten? Use an email link"),
    el(
      "p",
      { class: "muted" },
      "In the email, right-click the link and choose Copy link address, then paste it here. " +
        "At most about 2 emails can be sent per hour.",
    ),
    el("div", { class: "row" }, send),
    linkForm,
  );

  show(
    el("p", { class: "slogan" }, "Talk. We’ll remember."),
    el("h1", {}, "Sign in"),
    el("p", {}, "To let Claude read your meetings, sign in with the same email and password as in the app."),
    message ? errorLine(message) : "",
    form,
    byEmail,
    status,
  );
}

async function consent(session) {
  const { data, error } = await db.auth.oauth.getAuthorizationDetails(id);
  if (error) {
    if (/session|jwt|expired/i.test(error.message)) return signIn("Your sign-in expired. Please sign in again.");
    show(
      el("h1", {}, "This request can't be completed"),
      errorLine(error.message),
      el("p", { class: "muted" }, "Go back to Claude and start connecting again."),
    );
    return;
  }
  // Already approved earlier: continue straight back to the app.
  if (!data.authorization_id && data.redirect_url) {
    location.assign(data.redirect_url);
    return;
  }
  const host = redirectHost(data.redirect_uri);
  const name = data.client?.name || "An application";
  const approve = el("button", { class: "primary" }, "Allow access");
  const deny = el("button", {}, "Deny");
  const busy = (b) => [approve, deny].forEach((x) => (x.disabled = b));
  approve.addEventListener("click", async () => {
    busy(true);
    const { error } = await db.auth.oauth.approveAuthorization(id);
    if (error) {
      busy(false);
      approve.after(errorLine(error.message));
    }
  });
  deny.addEventListener("click", async () => {
    busy(true);
    const { error } = await db.auth.oauth.denyAuthorization(id);
    if (error) busy(false);
  });
  show(
    el("h1", {}, `${name} wants to read your meetings`),
    el("p", {}, "It will be able to:"),
    el(
      "ul",
      {},
      el("li", {}, "search and read your synced meetings: titles, dates, notes and transcripts, and your databases"),
      el("li", {}, "see your pages, projects, sub-projects, participants and tags"),
      el("li", {}, "add a project, participants or tags to a meeting, when you choose them"),
      el("li", {}, "write a summary on a meeting, and leave tasks, decisions and database rows for you to check"),
    ),
    el("p", {}, "It cannot delete anything or write on your pages. Audio never leaves your computer."),
    el(
      "p",
      { class: "muted" },
      "Access goes to ",
      el("span", { class: "host" }, host),
      isClaude(data.redirect_uri) ? " (Claude)." : ". Only allow this if you started it yourself.",
    ),
    el("div", { class: "row" }, approve, deny),
    el(
      "p",
      { class: "muted" },
      `Signed in as ${session.user.email}. `,
      el("button", {
        class: "link",
        onclick: async () => {
          // This browser only: the default ends every session, Claude's included.
          await db.auth.signOut({ scope: "local" });
          signIn();
        },
      }, "Not you?"),
    ),
  );
}

main().catch((e) => show(errorLine(`Something went wrong: ${e.message}`)));
