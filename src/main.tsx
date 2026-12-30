import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  BookOpen,
  LibraryBig,
  Sun,
  Moon,
  Settings2,
  UserRound,
  Quote,
  ArrowRight,
  LogOut,
  BookCheck,
  Feather,
  Bookmark,
  Check,
  CloudOff,
  Globe,
  Menu,
  X,
  History,
  Heart,
  Share2,
  Download,
  Plus,
  ShieldCheck,
} from "lucide-react";
import { db, backup, list, restore, readFile, type Book } from "./store";
import type { Session, Profile } from "./cloud";
import { Library, Share, Dialog } from "./library";
import "./style.css";
const emulated =
  import.meta.env.DEV &&
  import.meta.env.VITE_FIREBASE_PROJECT_ID === "demo-kitapsore";
const configured = !!(
  import.meta.env.VITE_FIREBASE_API_KEY &&
  import.meta.env.VITE_FIREBASE_AUTH_DOMAIN &&
  import.meta.env.VITE_FIREBASE_PROJECT_ID &&
  import.meta.env.VITE_FIREBASE_APP_ID
);
const api = () => import("./cloud");
export type T = (kk: string, ru: string) => string;
const route = () => location.hash.slice(1) || "home";
const go = (v: string) => {
  location.hash = v;
};
const Logo = () => (
  <a className="word" href="#home">
    KitapSöre
  </a>
);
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
    [error, E] = useState(""),
    [menu, M] = useState(false),
    [share, H] = useState(false),
    [books, B] = useState<Book[]>([]),
    [mode, A] = useState("login"),
    [busy, W] = useState(false),
    [msg, N] = useState(""),
    [incoming, I] = useState<Book[] | null>(null);
  const t: T = (a, b) => (lang === "kk" ? a : b);
  const profile = session?.profile,
    owner = profile ? session!.uid : "guest",
    page = path.split("/")[0];
  const current = useRef(owner);
  current.current = owner;
  const revision = useRef(0);
  const reload = async () => {
    const expected = ++revision.current;
    const rows = await list(owner);
    if (owner === current.current && expected === revision.current) B(rows);
  };
  useEffect(() => {
    const change = () => {
      setPath(route());
      M(false);
      H(false);
      I(null);
      N("");
      if (!location.hash.includes("/")) window.scrollTo(0, 0);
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
    if (configured)
      api()
        .then((c) =>
          c.watch(
            (s) => {
              revision.current++;
              B([]);
              H(false);
              I(null);
              S(s);
              R(true);
              E("");
              N("");
              if (s?.profile) {
                L(s.profile.language);
                D(s.profile.dark);
              }
            },
            () => {
              R(false);
              E(
                "Firebase · " +
                  t("Профиль ашылмады", "Не удалось загрузить профиль"),
              );
            },
          ),
        )
        .catch(() => E("Firebase · Offline"));
  }, []);
  useEffect(() => {
    if (ready) reload().catch(() => E("IndexedDB"));
  }, [owner, ready, session]);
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
  const shelf = t("Менің сөрем", "Моя полка"),
    account = t("Жеке кабинет", "Личный кабинет"),
    settings = t("Баптаулар", "Настройки"),
    login = t("Кіру", "Войти"),
    guest = t("Қонақ", "Гость");
  const links: [string, string, React.ReactNode][] = [
    ["profile", account, <UserRound />],
    ["library", shelf, <LibraryBig />],
    ["wish", t("Қалаулар", "Желания"), <Heart />],
    ["quotes", t("Дәйексөздер", "Цитаты"), <Quote />],
    ["history", t("Оқу тарихы", "История чтения"), <History />],
    ["settings", settings, <Settings2 />],
  ];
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
      ) : null}
      {session ? (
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
            <fieldset disabled={!configured || busy}>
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
    "Кітаптар тек осы браузерде сақталады. Деректерді тазаламас бұрын көшірме жасаңыз.",
    "Книги хранятся только в этом браузере. Перед очисткой данных сделайте резервную копию.",
  );
  const dataBox = (
    <section>
      <h2>{t("Деректер", "Данные")}</h2>
      <p>{local}</p>
      <div className="actions">
        <button className="outline" onClick={() => backup(books)}>
          <Download />
          ZIP
        </button>
        <label className="outline file">
          {t("Қалпына келтіру", "Импорт ZIP / JSON")}
          <input
            type="file"
            accept=".zip,.json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f)
                run(async () =>
                  I(
                    (await readFile(f)).filter(
                      (b) =>
                        !f.name.endsWith(".json") || !/^demo\d+$/.test(b.id),
                    ),
                  ),
                );
              e.target.value = "";
            }}
          />
        </label>
        <button className="outline" onClick={() => H(true)}>
          <Share2 />
          {t("Бөлісу", "Поделиться")}
        </button>
      </div>
      {profile && (
        <button onClick={() => run(async () => I(await list("guest")))}>
          {t("Қонақ сөресін көшіру", "Скопировать гостевую полку")}
        </button>
      )}
    </section>
  );
  const card = (
    <div className="card">
      <div className="land" />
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
      <header>
        <Logo />
        <nav>
          {tools}
          <a
            className="outline"
            href={page === "profile" ? "#library" : "#profile"}
          >
            <UserRound />
            {page === "profile" ? shelf : profile?.name || account}
          </a>
        </nav>
      </header>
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
          </section>
          <img className="books" alt="" src="/books.webp" />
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
          <footer>
            <Logo />
            <p>{t("Жеке кітапхана", "Личная библиотека")}</p>
            <nav>
              <a href="#library">{shelf}</a>
              <a href="#settings">{settings}</a>
            </nav>
            <small>© KitapSöre · easouthpaw.dev</small>
          </footer>
        </main>
      ) : !ready ? (
        <main className="wrap">
          {error || "…"}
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
        <main className="desk">
          <button className="mobile" onClick={() => M(!menu)}>
            <Menu />
            {t("Мәзір", "Меню")}
          </button>
          <aside className={menu ? "open" : ""}>
            {links.map(([k, s, i]) => (
              <a key={k} className={page === k ? "sel" : ""} href={"#" + k}>
                {i}
                {s}
              </a>
            ))}
            {session && (
              <button onClick={() => run(async () => (await api()).logout())}>
                <LogOut />
                {t("Шығу", "Выйти")}
              </button>
            )}
          </aside>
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
                    {page === "settings" && (
                      <div className="actions">{tools}</div>
                    )}
                    {page === "settings" ? (
                      dataBox
                    ) : (
                      <p className="hint">{local}</p>
                    )}
                    {profile && page === "settings" && (
                      <button
                        className="danger"
                        onClick={() =>
                          run(async () => {
                            if (
                              confirm(
                                t(
                                  "Профиль мен жергілікті кітаптарды жою керек пе?",
                                  "Удалить профиль и местные книги? Сначала сохраните ZIP.",
                                ),
                              )
                            ) {
                              await (await api()).remove();
                              await db.books.where({ owner }).delete();
                            }
                          })
                        }
                      >
                        {t("Аккаунтты жою", "Удалить аккаунт")}
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
            {page === "profile" && !profile && <p className="hint">{local}</p>}
          </article>
        </main>
      ) : (
        <Library
          key={owner}
          {...{ books, owner, reload, t, path }}
          onShare={() => H(true)}
        />
      )}
      {share && <Share books={own} t={t} close={() => H(false)} />}
      {incoming && (
        <Dialog close={() => I(null)}>
          <h2>
            {t("Импорт", "Импорт")} · {incoming.length}
          </h2>
          <p>
            {t(
              "Бірдей ID өткізіледі. Ескі JSON демо кітаптары алынып тасталды.",
              "При объединении одинаковые ID пропускаются. Демо из старого JSON исключено.",
            )}
          </p>
          {incoming.map((b, i) => (
            <div className="row" key={i}>
              {b.title}
              <button onClick={() => I(incoming.filter((_, j) => i !== j))}>
                <X />
              </button>
            </div>
          ))}
          {[false, true].map((replace) => (
            <button
              disabled={!incoming.length || busy}
              key={String(replace)}
              onClick={() =>
                run(async () => {
                  if (replace) {
                    if (
                      !confirm(
                        t(
                          "Барлығын ауыстыру керек пе?",
                          "Заменить всю библиотеку?",
                        ),
                      )
                    )
                      return;
                    backup(books);
                  }
                  await restore(owner, incoming, replace);
                  I(null);
                  await reload();
                })
              }
            >
              {replace
                ? t("Ауыстыру", "Заменить")
                : t("Біріктіру", "Объединить")}
            </button>
          ))}
        </Dialog>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
