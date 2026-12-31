import { useEffect, useState, useRef, type ReactNode } from "react";
import {
  PanelLeftClose,
  PanelLeftOpen,
  Send,
  Mail,
  UserRound,
  Settings2,
  LibraryBig,
  Heart,
  Quote,
  History,
  LogOut,
} from "lucide-react";
import { Dialog } from "./library";
import type { T } from "./main";

const Logo = () => (
  <a className="word" href="#home">
    KitapSöre
  </a>
);
const contacts = [
  ["Telegram", "https://t.me/easouthpaw", <Send />],
  [
    "Instagram",
    "https://www.instagram.com/easouthpaw/",
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.4" cy="6.6" r="1" stroke="none" fill="currentColor" />
    </svg>,
  ],
  [
    "GitHub",
    "https://github.com/easouthpaw",
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9 21v-3c-4 1-4-2-6-2.5M9 18c0-1 .2-1.8 1-2.5-3.6-.4-7-1.6-7-6 0-1.6.6-2.9 1.7-4-.2-.7-.4-2 .2-3.2 1.1 0 2.7.6 4 1.5a15 15 0 0 1 6.2 0c1.3-.9 2.9-1.5 4-1.5.6 1.2.4 2.5.2 3.2 1.1 1.1 1.7 2.4 1.7 4 0 4.4-3.4 5.6-7 6 .8.7 1 1.5 1 2.5v3" />
    </svg>,
  ],
] as const;
const address = "aibolatermekbay@internet.ru";

function EmailDialog({ t, close }: { t: T; close: () => void }) {
  const field = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      setNotice(t("Мекенжай көшірілді", "Адрес скопирован"));
    } catch {
      field.current?.focus();
      field.current?.select();
      setNotice(
        t("Мекенжайды қолмен көшіріңіз", "Скопируйте выделенный адрес вручную"),
      );
    }
  }
  return (
    <Dialog close={close}>
      <h2>{t("Электрондық пошта", "Электронная почта")}</h2>
      <input
        ref={field}
        className="contact-address"
        aria-label="Email"
        readOnly
        value={address}
        onClick={(e) => e.currentTarget.select()}
      />
      <div className="actions">
        <button className="primary" onClick={copy}>
          {t("Көшіру", "Скопировать адрес")}
        </button>
        <a href={"mailto:" + address}>{t("Поштада ашу", "Открыть в почте")}</a>
      </div>
      <p role="status">{notice}</p>
    </Dialog>
  );
}

function Footer({ t, toggleTheme }: Pick<Props, "t" | "toggleTheme">) {
  const [legal, setLegal] = useState<number | null>(null);
  const [email, setEmail] = useState(false);
  const items = [
    [
      t("Құпиялылық саясаты", "Политика конфиденциальности"),
      t(
        "Кітаптар мен жазбалар осы браузерде сақталады. Кірген кезде Firebase пошта мекенжайы мен профиль параметрлерін өңдейді. Кітап іздегенде сұрау сыртқы каталогтарға жіберіледі.",
        "Книги и заметки хранятся в этом браузере. При входе Firebase обрабатывает почту и настройки профиля. Поисковые запросы по изданиям передаются внешним каталогам.",
      ),
    ],
    [
      t("Пайдалану шарттары", "Пользовательское соглашение"),
      t(
        "Кітапхананың сақтық көшірмесін жасаңыз. Тек бөлісуге құқығыңыз бар материалдарды жариялаңыз.",
        "Сохраняйте резервную копию библиотеки. Делитесь только материалами, на распространение которых у вас есть права.",
      ),
    ],
  ];
  return (
    <>
      <footer>
        <div className="footer-inner">
          <div className="footer-main">
            <div className="footer-brand">
              <Logo />
              <span>
                {t(
                  "Кітаптар, ойлар және естеліктер.",
                  "Книги, мысли и воспоминания.",
                )}
              </span>
            </div>
            <div className="footer-group">
              <strong>{t("Жоба", "Проект")}</strong>
              <a href="#library">{t("Менің сөрем", "Моя полка")}</a>
              <a href="#profile">{t("Жеке кабинет", "Личный кабинет")}</a>
            </div>
            <div className="footer-group">
              <strong>{t("Баптаулар", "Настройки")}</strong>
              <button onClick={toggleTheme}>
                {t("Тақырыпты өзгерту", "Сменить тему")}
              </button>
              <a href="#settings">
                {t("Деректер және экспорт", "Данные и экспорт")}
              </a>
            </div>
          </div>
          <div className="footer-bottom">
            <small>© 2026 KitapSöre</small>
            <div className="legal">
              {items.map(([title], i) => (
                <button key={i} onClick={() => setLegal(i)}>
                  {title}
                </button>
              ))}
            </div>
            <nav aria-label={t("Байланыс", "Контакты")}>
              {contacts.map(([name, url, icon]) => (
                <a
                  key={name}
                  href={url}
                  aria-label={name}
                  title={name}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {icon}
                </a>
              ))}
              <button
                aria-label="Email"
                title="Email"
                aria-haspopup="dialog"
                onClick={() => setEmail(true)}
              >
                <Mail />
              </button>
            </nav>
          </div>
        </div>
      </footer>
      {email && <EmailDialog t={t} close={() => setEmail(false)} />}
      {legal !== null && (
        <Dialog close={() => setLegal(null)}>
          <h2>{items[legal][0]}</h2>
          <p>{items[legal][1]}</p>
          <small>{t("Алдын ала нұсқа", "Предварительная версия")}</small>
        </Dialog>
      )}
    </>
  );
}

type Props = {
  page: string;
  t: T;
  tools: ReactNode;
  toggleTheme: () => void;
  name?: string;
  logout?: () => void;
  children: ReactNode;
};
export function Layout({
  page,
  t,
  tools,
  toggleTheme,
  name,
  logout,
  children,
}: Props) {
  const home = page === "home";
  const [small, setSmall] = useState(
    () => matchMedia("(max-width: 980px)").matches,
  );
  useEffect(() => {
    const mq = matchMedia("(max-width: 980px)");
    const update = () => setSmall(mq.matches);
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  const [expanded, setExpanded] = useState(() => ({
    desktop: localStorage["ks-sidebar-desktop"] !== "false",
    mobile: localStorage["ks-sidebar-mobile"] === "true",
  }));
  const device = small ? "mobile" : "desktop",
    open = expanded[device];
  function toggle() {
    localStorage["ks-sidebar-" + device] = String(!open);
    setExpanded({ ...expanded, [device]: !open });
  }
  const account = t("Жеке кабинет", "Личный кабинет"),
    shelf = t("Менің сөрем", "Моя полка");
  const links: [string, string, ReactNode][] = [
    ["profile", account, <UserRound />],
    ["library", shelf, <LibraryBig />],
    ["wish", t("Қалаулар", "Желания"), <Heart />],
    ["quotes", t("Дәйексөздер", "Цитаты"), <Quote />],
    ["history", t("Оқу тарихы", "История чтения"), <History />],
    ["settings", t("Баптаулар", "Настройки"), <Settings2 />],
  ];
  const toggleLabel = open
    ? t("Мәзірді жасыру", "Свернуть меню")
    : t("Мәзірді көрсету", "Развернуть меню");
  return (
    <>
      <header>
        <div className="brand">
          {!home && (
            <button
              className="toggle"
              aria-label={toggleLabel}
              title={toggleLabel}
              aria-controls="sidebar"
              aria-expanded={open}
              onClick={toggle}
            >
              {open ? <PanelLeftClose /> : <PanelLeftOpen />}
            </button>
          )}
          <Logo />
        </div>
        <nav>
          {tools}
          <a
            className="outline"
            href={page === "profile" ? "#library" : "#profile"}
            aria-label={page === "profile" ? shelf : account}
          >
            <UserRound />
            {page === "profile" ? shelf : name || account}
          </a>
        </nav>
      </header>
      {home ? (
        children
      ) : (
        <div className={"desk" + (open ? "" : " collapsed")}>
          <aside id="sidebar" hidden={!open} aria-label={t("Мәзір", "Меню")}>
            {links.map(([k, s, i]) => (
              <a
                key={k}
                aria-current={page === k ? "page" : undefined}
                className={page === k ? "sel" : ""}
                href={"#" + k}
              >
                {i}
                {s}
              </a>
            ))}
            {logout && (
              <button onClick={logout}>
                <LogOut />
                {t("Шығу", "Выйти")}
              </button>
            )}
          </aside>
          {children}
        </div>
      )}
      <Footer t={t} toggleTheme={toggleTheme} />
    </>
  );
}
