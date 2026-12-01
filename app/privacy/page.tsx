import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy · Journal Keeper" };

export default function Privacy() {
  return (
    <>
      <div className="topbar">
        <div style={{ width: 44 }} />
        <a href="/" className="wordmark" style={{ color: "var(--ink)", textDecoration: "none" }}>Journal Keeper</a>
        <div style={{ width: 44 }} />
      </div>
      <main className="doc">
        <h1 className="h1">How your privacy works</h1>

        <section>
          <div className="label">The short version</div>
          <p>
            Your entries are encrypted on your own device, with a key made from your password, before they&apos;re saved.
            The database only ever holds scrambled text. The person who runs this site can&apos;t read your journal, and
            neither can the hosting companies.
          </p>
        </section>

        <section>
          <div className="label">How it works</div>
          <ul>
            <li>When you sign up, your browser creates a random encryption key for your journal.</li>
            <li>That key is locked with your password and, separately, with your recovery key. Only the locked versions are stored.</li>
            <li>Your actual password never leaves your device. The sign-in service receives a one-way scrambled version of it that can&apos;t unlock your journal.</li>
            <li>Every entry is encrypted in your browser before it&apos;s sent, and decrypted in your browser when you read it.</li>
            <li>Search runs on your device, over your decrypted entries.</li>
          </ul>
        </section>

        <section>
          <div className="label">What the site owner can see</div>
          <ul>
            <li>Your email address.</li>
            <li>Which days you wrote on, when you saved, and roughly how long each entry is (encrypted text is about the size of the original).</li>
            <li>Your display settings, like night mode and when your day starts.</li>
          </ul>
          <p>Not your words, your summaries, your questions or your saved explorations — those are all encrypted.</p>
        </section>

        <section>
          <div className="label">AI features (Themes and Ask)</div>
          <p>
            Summaries and questions need something to read. When you open a summary or ask a question, your browser decrypts
            just the entries that request needs and sends them, over an encrypted connection, through this site&apos;s server to
            Claude, Anthropic&apos;s AI model. The server passes them along and keeps nothing; it doesn&apos;t log your writing.
            The answer comes back to your browser and is encrypted before it&apos;s saved.
          </p>
          <p>
            Anthropic&apos;s commercial terms say it may not train its models on data sent this way. If you&apos;d rather nothing you
            write ever leaves your device unencrypted, turn off <strong>AI features</strong> in Settings. Everything else keeps working.
          </p>
        </section>

        <section>
          <div className="label">What you&apos;re trusting</div>
          <p>
            Encryption that runs in a web page depends on the page&apos;s code being honest. Someone who controls the site could,
            in principle, change that code to capture passwords. The code for this site is available to read, so anyone
            technical can check what it does. If that matters to you, ask a technical friend to look it over.
          </p>
        </section>

        <section>
          <div className="label">If you forget your password</div>
          <p>
            Your recovery key unlocks your journal so you can set a new password. If you lose both, no one can decrypt your
            entries — not you, and not the site owner. That&apos;s the price of real privacy, so keep your recovery key safe.
          </p>
        </section>

        <section>
          <div className="label">Your data is yours</div>
          <ul>
            <li>Export every entry at any time from Settings, as text or a printable PDF.</li>
            <li>Delete your account from Settings. That permanently erases your account and everything in it.</li>
          </ul>
        </section>
      </main>
    </>
  );
}
