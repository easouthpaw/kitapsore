import { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  BookOpen,
  LibraryBig,
  Sun,
  Moon,
  Settings2,
  Quote,
  ArrowRight,
  BookCheck,
  Feather,
  Check,
  CloudOff,
  Globe,
  X,
  ShieldCheck,
} from "lucide-react";
import { clearOwner, db, download, list, type Book } from "./store";
import { changeLibraryBook } from "./bookChange";
import type { Session, Profile } from "./cloud";
import { LibraryData } from "./LibraryData";
import { LibraryRecovery } from "./LibraryRecovery";
import { Library, Share, bookDraft } from "./library";
import "@fontsource-variable/onest";
import { Layout } from "./Layout";
import { useBackground } from "./Background";
import { librarySession, setLibraryOwner } from "./librarySession";
import { RemoveAccount } from "./RemoveAccount";
import "./style.css";
const emulated =
  import.meta.env.DEV &&
  ["demo-kitapsore", "demo-kitapsore-ci"].includes(
    import.meta.env.VITE_FIREBASE_PROJECT_ID,
  );
const configured = !!(
  import.meta.env.VITE_FIREBASE_API_KEY &&
  import.meta.env.VITE_FIREBASE_AUTH_DOMAIN &&
  import.meta.env.VITE_FIREBASE_PROJECT_ID &&
  import.meta.env.VITE_FIREBASE_APP_ID
);
const api = () => import("./cloud");
const cleanupKey = "ks-pending-cleanup:";
function nextCleanup() {
  if (!emulated) return;
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(cleanupKey) && localStorage[key] === "1")
    .map((key) => key.slice(cleanupKey.length))
    .find((uid) => uid !== "guest" && /^[a-zA-Z0-9_-]+$/.test(uid));
}
export type T = (kk: string, ru: string) => string;
const route = () => location.hash.slice(1) || "home";
function Avatar({ v = 0 }: { v?: number }) {
  return (
    <div className={"avatar v" + v}>
      {v === 1 ? (
        <Feather />
      ) : v === 2 ? (
        <BookOpen />
      ) : (
        <svg
          viewBox="0 0 64 64"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path
            d="M14 31Q8 5 32 6Q56 5 50 31M15 22Q16 37 32 40Q48 37 49 22"
            fill="#ffefd9"
          />
          <path
            d="M12 25Q7 3 32 4Q55 3 52 25Q46 22 43 14Q43 21 34 23L35 14Q29 23 18 24L22 16Q19 23 12 25Z"
            fill="currentColor"
          />
          <path d="M23 27v1m17-1v1m-11 5q3 2 6 0M16 30q-7-6-3-8m35 8q7-6 3-8M7 54Q12 37 26 38M57 54Q52 37 38 38" />
          <path
            d="M32 46Q23 40 10 41L14 56Q23 55 32 60Q41 55 50 56L54 41Q41 40 32 46V60"
            fill="white"
          />
          <path d="M14 48Q4 45 9 53l6 1zm36 0q10-3 5 5l-6 1z" fill="#ffefd9" />
        </svg>
      )}
    </div>
  );
}
function App() {
  const [path, setPath] = useState(route),
    [lang, L] = useState<"ru" | "kk">(localStorage.lang === "ru" ? "ru" : "kk"),
    [dark, D] = useState(localStorage["ms-theme"] === "dark"),
    [session, S] = useState<Session | null>(null),
    [ready, R] = useState(!configured),
    [profileSignal, setProfileSignal] = useState<AbortSignal>(),
    [checked, setChecked] = useState<AbortSignal>(),
    [incomplete, setIncomplete] = useState(false),
    [error, E] = useState(""),
    [share, H] = useState(false),
    [books, B] = useState<Book[]>([]),
    [mode, A] = useState("login"),
    [busy, W] = useState(false),
    [pendingCleanup, setPendingCleanup] = useState(nextCleanup),
    [msg, N] = useState("");
  const t: T = (a, b) => (lang === "kk" ? a : b);
  const profile = session?.profile,
    owner = profile ? session!.uid : "guest",
    page = path.split("/")[0];
  const current = useRef(owner);
  current.current = owner;
  const revision = useRef(0);
  const reload = async () => {
    const session = librarySession();
    if (session.owner !== owner) return;
    const expected = ++revision.current;
    const rows =
      db.verno === 4
        ? await (await import("./shelfJob")).loadShelf(
            db,
            owner,
            session.signal,
          )
        : await list(owner);
    if (
      !session.signal.aborted &&
      owner === current.current &&
      expected === revision.current
    )
      B(rows);
  };
  const saveBook = async (before: Book | null, after: Book | null) => {
    const session = librarySession();
    const expected = revision.current;
    const shelf = await changeLibraryBook(owner, before, after);
    if (session.signal.aborted || owner !== current.current) return;
    if (!shelf || revision.current !== expected) return reload();
    ++revision.current;
    B(shelf);
  };
  useEffect(() => {
    const change = (event: HashChangeEvent) => {
      setPath(route());
      H(false);
      N("");
      const previous = new URL(event.oldURL).hash.split("/")[0];
      if (!location.hash.includes("/") && previous !== location.hash)
        window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.classList.toggle("dark", dark);
    localStorage.lang = lang;
    localStorage["ms-theme"] = dark ? "dark" : "light";
  }, [lang, dark]);
  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let previousSignal: AbortSignal | undefined;
    if (!configured) {
      setLibraryOwner("guest");
      setProfileSignal(librarySession().signal);
    }
    if (configured)
      api()
        .then((c) => {
          if (expired) return;
          unsubscribe = c.watch(
            (s) => {
              if (expired) return;
              setLibraryOwner(s?.profile ? s.uid : "guest");
              const { signal } = librarySession();
              if (signal !== previousSignal) {
                previousSignal = signal;
                revision.current++;
                setProfileSignal(signal);
                B([]);
                H(false);
              }
              S(s);
              if (!s) A("login");
              R(true);
              E("");
              N("");
              if (s?.profile) {
                L(s.profile.language);
                D(s.profile.dark);
              }
            },
            () => {
              setLibraryOwner(null);
              R(false);
              E(
                "Firebase · " +
                  t("Профиль ашылмады", "Не удалось загрузить профиль"),
              );
            },
            () => {
              setLibraryOwner(null);
              setProfileSignal(undefined);
              S(null);
              B([]);
              H(false);
              N("");
            },
          );
        })
        .catch(() => E("Firebase · Offline"));
    return () => unsubscribe?.();
  }, []);
  useEffect(() => {
    if (!ready || !profileSignal) return;
    const signal = profileSignal;
    let live = true;
    async function openProfile() {
      await reload();
      if (live && !signal.aborted) setChecked(signal);
    }
    openProfile().catch((cause) => {
      if (live && !signal.aborted) {
        setIncomplete(
          cause instanceof Error && cause.message === "incomplete snapshot",
        );
        E(
          t(
            "Сөрені тексеру мүмкін болмады. Бетті жаңартыңыз.",
            "Не удалось проверить полку. Обновите страницу.",
          ),
        );
      }
    });
    return () => {
      live = false;
    };
  }, [owner, ready, profileSignal]);
  async function cleanup(uid: string) {
    if (!emulated || !uid || uid === "guest") throw Error("invalid owner");
    // Only record a retry after Auth confirms deletion. An interrupted
    // reauthentication must never schedule a library for removal.
    try {
      localStorage.setItem(cleanupKey + uid, "1");
    } catch {
      // A full storage quota must not prevent IndexedDB cleanup.
    }
    try {
      localStorage.removeItem("ks-profile:" + uid);
      for (const key of Object.keys(localStorage))
        if (key.startsWith("goal:" + uid + ":")) localStorage.removeItem(key);
      await clearOwner(db, uid);
      localStorage.removeItem(cleanupKey + uid);
      setPendingCleanup(nextCleanup());
    } catch {
      setPendingCleanup(uid);
    }
  }
  async function run(fn: () => Promise<unknown>, success = "") {
    W(true);
    N("");
    try {
      await fn();
      N(success);
    } catch (e: any) {
      N(
        e.message === "reauth"
          ? t("Қайта кіріңіз", "Сначала войдите заново")
          : t(
              "Әрекет орындалмады. Деректерді және желіні тексеріңіз.",
              "Не удалось выполнить действие. Проверьте данные и подключение.",
            ),
      );
    } finally {
      W(false);
    }
  }
  async function change(data: Partial<Profile>) {
    if (profile && session) {
      await (await api()).edit(session.uid, data);
      S((prev) =>
        prev?.uid === session.uid && prev?.profile
          ? { ...prev, profile: { ...prev.profile, ...data } }
          : prev,
      );
    }
    if (data.language) L(data.language);
    if (data.dark !== undefined) D(data.dark);
  }
  const tools = (
    <>
      <button
        onClick={() =>
          run(() => change({ language: lang === "ru" ? "kk" : "ru" }))
        }
      >
        <Globe />
        {lang === "ru" ? "Қаз" : "Рус"}
      </button>
      <button
        aria-label={t("Тақырып", "Тема")}
        onClick={() => run(() => change({ dark: !dark }))}
      >
        {dark ? <Sun /> : <Moon />}
      </button>
    </>
  );
  const account = t("Жеке кабинет", "Личный кабинет"),
    settings = t("Баптаулар", "Настройки"),
    login = t("Кіру", "Войти"),
    guest = t("Қонақ", "Гость");
  const own = books.filter((x) => x.status !== "wish");
  const stats = [
    [<LibraryBig />, own.length, t("Кітап", "Книг")],
    [
      <BookCheck />,
      own.filter((x) => x.status === "read").length,
      t("Оқылды", "Прочитано"),
    ],
    [
      <Quote />,
      own.reduce((a, b) => a + b.quotes.length, 0),
      t("Дәйексөз", "Цитат"),
    ],
  ] as const;
  const authBox = (
    <section className="auth">
      <h2>
        {session
          ? t("Поштаны растаңыз", "Подтвердите адрес")
          : mode === "register"
            ? t("Тіркелу", "Регистрация")
            : mode === "reset"
              ? t("Құпиясөзді қалпына келтіру", "Восстановить пароль")
              : t("KitapSöre-ге кіру", "Войти в KitapSöre")}
      </h2>
      {!configured ? (
        <p className="notice">
          <CloudOff />
          {t(
            "Кіру әлі бапталмаған. Қонақ ретінде сөрені пайдалана аласыз.",
            "Вход пока не настроен. Полкой можно пользоваться в гостевом режиме.",
          )}
        </p>
      ) : session ? (
        <>
          <p>{session.email}</p>
          <button
            className="primary"
            onClick={() => run(async () => (await api()).refresh())}
          >
            {t("Растадым", "Я подтвердил почту")}
          </button>
          <button
            disabled={busy}
            onClick={() =>
              run(
                async () => (await api()).resend(),
                t("Жіберілді", "Письмо отправлено"),
              )
            }
          >
            {t("Қайталау", "Отправить ещё раз")}
          </button>
        </>
      ) : (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget),
                mail = String(data.get("email")).trim(),
                pw = String(data.get("password"));
              run(
                async () => {
                  const c = await api();
                  if (mode === "register") await c.register(mail, pw);
                  else if (mode === "reset") await c.reset(mail);
                  else await c.login(mail, pw);
                },
                mode === "reset"
                  ? t("Поштаңызды тексеріңіз", "Проверьте почту")
                  : "",
              );
            }}
          >
            <fieldset disabled={busy}>
              <button
                className="outline wide"
                type="button"
                onClick={() => run(async () => (await api()).google())}
              >
                <strong>G</strong>{" "}
                {t("Google арқылы кіру", "Войти через Google")}
              </button>
              <div className="or">{t("немесе", "или")}</div>
              <label>
                Email
                <input
                  type="email"
                  name="email"
                  required
                  autoComplete="email"
                  placeholder="name@example.com"
                />
              </label>
              {mode !== "reset" && (
                <label>
                  {t("Құпиясөз", "Пароль")}
                  <input
                    type="password"
                    name="password"
                    required
                    minLength={mode === "register" ? 12 : 1}
                    maxLength={128}
                    placeholder={
                      mode === "register"
                        ? t("Кемінде 12 таңба", "От 12 символов")
                        : "••••••••"
                    }
                    autoComplete={
                      mode === "register" ? "new-password" : "current-password"
                    }
                  />
                </label>
              )}
              <button className="primary wide">
                {mode === "register"
                  ? t("Тіркелу", "Создать аккаунт")
                  : mode === "reset"
                    ? t("Жіберу", "Отправить письмо")
                    : login}
                <ArrowRight />
              </button>
            </fieldset>
          </form>
          <div className="row">
            <button onClick={() => A(mode === "login" ? "register" : "login")}>
              {mode === "login" ? t("Тіркелу", "Регистрация") : login}
            </button>
            {mode === "login" && (
              <button onClick={() => A("reset")}>
                {t("Ұмыттыңыз ба?", "Забыли пароль?")}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
  const local = t(
    "Кітаптар тек осы браузерде сақталады. Аккаунт сөрені басқа құрылғылармен синхрондамайды. Деректерді тазаламас бұрын баптаулардан ZIP көшірмесін жүктеп алыңыз.",
    "Книги хранятся только в этом браузере. Аккаунт не синхронизирует полку между устройствами. Перед очисткой данных скачайте ZIP в настройках.",
  );
  const dataBox = (
    <LibraryData
      key={owner}
      {...{ owner, books, t, reload }}
      share={() => H(true)}
    />
  );
  const { preview, picker } = useBackground(owner, t);
  const card = (
    <div className="card">
      {preview}
      <Avatar v={profile?.avatar} />
      <div className="identity">
        <div>
          <h2>{profile?.name || guest}</h2>
          <span>
            {profile
              ? "#" + profile.number
              : t("Жергілікті сөре", "Локальная полка")}
          </span>
        </div>
        <a className="round" href="#settings" aria-label={settings}>
          <Settings2 />
        </a>
      </div>
      <div className="metrics">
        {stats.map(([icon, value, label]) => (
          <div key={label}>
            <b>
              {icon}
              {value}
            </b>
            <small>{label}</small>
          </div>
        ))}
      </div>
      <a href="#library" className="primary wide cta">
        <span>
          <ArrowRight />
        </span>
        {t("Сөреге өту", "Открыть полку")}
      </a>
    </div>
  );
  return (
    <>
      {emulated && (
        <div
          style={{
            textAlign: "center",
            padding: 6,
            background: "#ffedbe",
            color: "#473500",
          }}
        >
          Локальный тест · Используйте только вымышленные данные
        </div>
      )}
      <Layout
        page={page}
        tools={tools}
        toggleTheme={() => run(() => change({ dark: !dark }))}
        t={t}
        name={profile?.name}
        logout={
          session ? () => run(async () => (await api()).logout()) : undefined
        }
      >
        {pendingCleanup && (
          <div role="alert" className="notice">
            {t(
              "Аккаунт жойылды. Осы браузердегі деректерді тазалау аяқталмады.",
              "Аккаунт удалён. Не удалось очистить данные в этом браузере.",
            )}
            <button
              disabled={busy}
              onClick={() => run(() => cleanup(pendingCleanup))}
            >
              {t("Қайта тазалау", "Повторить очистку")}
            </button>
          </div>
        )}
        {msg && (
          <div role="alert" className="toast">
            {msg}
            <button onClick={() => N("")}>
              <X />
            </button>
          </div>
        )}
        {page === "home" ? (
          <main>
            <section className="hero">
              <div className="hero-copy">
                <h1>KitapSöre</h1>
                <p>
                  {t(
                    "Оқыған кітаптарың, сақталған ойларың және өзіңе ғана тән кітап сөрең.",
                    "Прочитанные книги, сохранённые мысли и твоя собственная книжная полка.",
                  )}
                </p>
                <a className="primary" href="#library">
                  {t("Сөреге өту", "Открыть полку")}
                  <ArrowUpRight />
                </a>
              </div>
              <div className="hero-reader">
                <img
                  src="/reader.png"
                  alt={t(
                    "Кітап оқып отырған қар барысы",
                    "Снежный барс читает книгу",
                  )}
                />
              </div>
            </section>
            <section className="about">
              <h2>{t("Әр кітап — бір әлем.", "Каждая книга — целый мир.")}</h2>
              <p>
                {t(
                  "Өз сөреңді жина. Оқу барысын бақыла. Әр кітаптан алған әсеріңді сақта.",
                  "Собирайте свою полку, отмечайте прогресс и сохраняйте впечатления.",
                )}
                <a href="#profile">
                  {account} <ArrowRight />
                </a>
              </p>
            </section>
          </main>
        ) : !ready || !profileSignal || checked !== profileSignal ? (
          <main className="wrap">
            {error || "…"}
            {error && ready && profileSignal && db.verno === 4 && (
              <LibraryRecovery
                owner={owner}
                signal={profileSignal}
                t={t}
                incomplete={incomplete}
              />
            )}
            {error && (
              <>
                <button onClick={() => location.reload()}>↻</button>
                <button onClick={() => run(async () => (await api()).logout())}>
                  {t("Шығу", "Выйти")}
                </button>
              </>
            )}
          </main>
        ) : ["profile", "settings"].includes(page) ? (
          <main className="account">
            <article>
              <h1>{page === "profile" ? account : settings}</h1>
              <div className="profile">
                {card}
                <div className="pane">
                  {page === "profile" && !profile ? (
                    authBox
                  ) : (
                    <>
                      {profile && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const form = new FormData(e.currentTarget);
                            run(
                              () =>
                                change({
                                  name: String(form.get("name")).trim(),
                                  avatar: Number(form.get("avatar")),
                                }),
                              t("Сақталды", "Сохранено"),
                            );
                          }}
                        >
                          <h2>{t("Профиль", "Профиль")}</h2>
                          <p>
                            <ShieldCheck /> {session?.email}
                          </p>
                          <label>
                            {t("Аты", "Имя")}
                            <input
                              name="name"
                              required
                              maxLength={60}
                              defaultValue={profile.name}
                            />
                          </label>
                          <div className="actions">
                            {[0, 1, 2].map((v) => (
                              <label key={v}>
                                <input
                                  type="radio"
                                  name="avatar"
                                  aria-label={"Avatar " + v}
                                  value={v}
                                  defaultChecked={profile.avatar === v}
                                />
                                <Avatar v={v} />
                              </label>
                            ))}
                          </div>
                          <button className="primary">
                            <Check />
                            {t("Сақтау", "Сохранить")}
                          </button>
                        </form>
                      )}
                      {profile && picker}
                      {page === "settings" && (
                        <div className="actions">{tools}</div>
                      )}
                      {page === "settings" ? (
                        dataBox
                      ) : (
                        <p className="hint">{local}</p>
                      )}
                      {emulated &&
                        profile &&
                        session &&
                        page === "settings" &&
                        !pendingCleanup && (
                          <RemoveAccount
                            key={"remove:" + owner}
                            {...{ t, session, busy }}
                            remove={(password) =>
                              run(async () => {
                                await (await api()).remove(
                                  owner,
                                  password,
                                  profileSignal,
                                );
                                await cleanup(owner);
                              })
                            }
                          />
                        )}
                    </>
                  )}
                </div>
              </div>
              {page === "profile" && !profile && (
                <p className="hint">
                  {local}{" "}
                  {t(
                    "Қонақ сөресі бөлек сақталады. Оған оралу үшін аккаунттан шығыңыз.",
                    "Гостевая полка хранится отдельно. Чтобы вернуться к ней, выйдите из аккаунта.",
                  )}
                </p>
              )}
            </article>
          </main>
        ) : (
          <Library
            key={owner + ":" + page}
            {...{ books, owner, reload, saveBook, t, path }}
            onShare={() => H(true)}
          />
        )}
      </Layout>
      {share && <Share books={own} t={t} close={() => H(false)} />}
    </>
  );
}
const root = createRoot(document.getElementById("root")!);
let expired = false;
function stopLibrary(changed: boolean) {
  expired = true;
  const draft = changed ? bookDraft() : "";
  setLibraryOwner(null);
  db.close();
  const t: T = (kk, ru) => (localStorage.lang === "ru" ? ru : kk);
  root.render(
    <main className="wrap">
      <h1>KitapSöre</h1>
      <p role="alert">
        {changed
          ? t(
              "Басқа қойындыда кітапхана өзгерді. Жалғастыру үшін бетті жаңартыңыз.",
              "Библиотека изменилась в другой вкладке. Обновите страницу, чтобы продолжить.",
            )
          : t(
              "Кітапхана ашылмады. Бетті жаңартыңыз.",
              "Не удалось открыть библиотеку. Обновите страницу.",
            )}
      </p>
      {draft && (
        <section className="recovery">
          <p>
            {t(
              "Бетті жаңартқанда мәтін өшеді. Алдымен оны көшіріңіз немесе жүктеп алыңыз.",
              "После обновления этот текст исчезнет. Скопируйте его или скачайте черновик. Фотографии в TXT не входят.",
            )}
          </p>
          <textarea
            readOnly
            rows={8}
            aria-label={t("Нобай", "Черновик")}
            value={draft}
            onFocus={(e) => e.target.select()}
          />
          <button
            className="outline"
            onClick={() =>
              download("KitapSore-draft.txt", draft, "text/plain;charset=utf-8")
            }
          >
            {t("Нобайды жүктеп алу · TXT", "Скачать черновик · TXT")}
          </button>
        </section>
      )}
      <button className="primary" onClick={() => location.reload()}>
        {t("Бетті жаңарту", "Обновить страницу")}
      </button>
    </main>,
  );
}
db.on("versionchange", () => {
  stopLibrary(true);
  // Keep auto-open disabled until the user reloads this tab.
  return false;
});
async function start() {
  await db.open();
  // Dexie can open a newer native database with only the v3 tables mapped.
  if (db.backendDB().version === 40) {
    const { snapshotStores } = await import("./migrationStore");
    if (expired) return;
    db.close();
    db.version(4).stores(snapshotStores);
    await db.open();
  }
  if (expired) return;
  if (db.backendDB().version !== db.verno * 10)
    throw Error("unsupported schema");
  root.render(<App />);
}
start().catch(() => {
  if (!expired) stopLibrary(false);
});
