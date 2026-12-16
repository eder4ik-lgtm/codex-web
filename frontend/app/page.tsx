"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowDown,
  PanelLeft,
  Plus,
  Search,
  MessageSquare,
  Users,
  Shuffle,
  LockKeyhole,
  CodeXml,
  PenLine,
  Languages,
  Lightbulb,
  Square,
  X,
  ChevronDown,
  Monitor,
  LoaderCircle,
  Maximize2,
  Minimize2,
  CircleHelp,
  SquarePen,
} from "lucide-react";
import { Answer, CopyText, Logo, Wave } from "./visual";
import { api, init, stream, pending, labels, Turn, Chat, Account } from "./api";

const states: Record<string, string> = {
  queued: "В очереди",
  pending: "В работе",
  streaming: "В работе",
  done: "Готово",
  stopped: "Остановлено",
  error: "Ошибка",
};
const starters = [
  {
    icon: CodeXml,
    label: "Написать код",
    value: "Напиши код на Python, который ",
    color: "#6bd6c4",
  },
  {
    icon: PenLine,
    label: "Найти ошибку",
    value: "Найди причину ошибки и предложи исправление в коде\n\n",
    color: "#b9a2ff",
  },
  {
    icon: Lightbulb,
    label: "Рефакторинг",
    value: "Упрости этот код, сохранив поведение\n\n",
    color: "#efc17d",
  },
  {
    icon: Languages,
    label: "Написать тесты",
    value: "Напиши тесты для следующей функции\n\n",
    color: "#87baff",
  },
];

export default function App() {
  const [chats, setChats] = useState<Chat[]>([]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [chat, setChat] = useState("");
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [network, setNetwork] = useState("");
  const [working, setWorking] = useState("");
  const [warning, warn] = useState("");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [query, search] = useState("");
  const [panel, setPanel] = useState(false);
  const [dialog, show] = useState("");
  const [sending, setSending] = useState(false);

  const [expanded, expand] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [stopping, stopWait] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const current = useRef("");
  const sendingRef = useRef(false);
  const active = turns.find(pending)?.id;
  const selected = chats.find((c) => c.id === chat);
  const title = selected?.title;
  const empty = !turns.length;
  const connected = accounts.filter((p) => p.enabled);
  const ready = connected.length > 0;
  async function check() {
    try {
      setAccounts((await api("status")).accounts);
      setNetwork("");
    } catch (e) {
      setNetwork(
        e instanceof TypeError
          ? "Связь с Relay потеряна."
          : (e as Error).message,
      );
    }
  }
  async function manage(id: string, action: string) {
    if (working) return;
    setWorking(id || "add");
    warn("");
    try {
      await api(id ? "accounts/" + id + "/" + action : "accounts", {});
    } catch (e) {
      warn((e as Error).message);
    } finally {
      await check();
      setWorking("");
    }
  }
  async function list() {
    try {
      setChats(await api("chats"));
    } catch {}
  }
  async function choose(id?: string) {
    if (sendingRef.current) return;
    const next = id || crypto.randomUUID();
    current.current = next;
    setChat(next);
    setTurns([]);
    setError("");
    setDraft("");
    expand(false);
    search("");
    show("");
    follow.current = true;
    setScrolled(false);
    if (window.innerWidth <= 760) setPanel(false);
    if (id) {
      sessionStorage.setItem("chat", id);
      try {
        const rows = await api("chats/" + id);
        if (current.current === id) setTurns(rows);
      } catch (e) {
        setError((e as Error).message);
      }
    } else {
      sessionStorage.removeItem("chat");
      box.current?.focus();
    }
  }
  useEffect(() => {
    init();
    check();
    list();
    choose(sessionStorage.getItem("chat") || undefined);
    setPanel(window.innerWidth > 760);
    const timer = setInterval(() => {
      check();
      list();
    }, 2500);
    function shortcuts(e: KeyboardEvent) {
      if (e.key === "Escape") {
        show("");
        expand(false);
        if (window.innerWidth <= 760) setPanel(false);
      }
      if (e.ctrlKey || e.metaKey) {
        if (e.code === "KeyK") {
          e.preventDefault();
          show("search");
        }
        if (e.shiftKey && e.code === "KeyO") {
          e.preventDefault();
          choose();
        }
      }
    }
    window.addEventListener("keydown", shortcuts);
    return () => {
      clearInterval(timer);
      window.removeEventListener("keydown", shortcuts);
    };
  }, []);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    stopWait(false);
    async function read() {
      while (!controller.signal.aborted) {
        try {
          await stream(active!, controller.signal, (data) => {
            setTurns((prev) =>
              prev.map((t) => (t.id === active ? { ...t, ...data } : t)),
            );
            setError("");
          });
          check();
          list();
          break;
        } catch {
          if (controller.signal.aborted) return;
          setError("Поток прерван. Восстанавливаем соединение…");
          await new Promise((resolve) => setTimeout(resolve, 1500));
        }
      }
    }
    read();
    return () => controller.abort();
  }, [active]);
  useEffect(() => {
    const input = box.current;
    if (input) {
      input.style.height = "auto";
      input.style.height = input.scrollHeight + "px";
    }
  }, [draft, expanded, chat]);
  function toEnd() {
    follow.current = true;
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }
  useEffect(() => {
    if (follow.current) toEnd();
  }, [turns]);
  async function send() {
    if (!draft.trim() || sendingRef.current || active) return;

    if (!ready) {
      show("browser");
      return;
    }
    const body = { chat, id: crypto.randomUUID(), prompt: draft.trim() };
    setError("");
    sendingRef.current = true;
    setSending(true);
    expand(false);
    try {
      const turn = await api("send", body);
      sessionStorage.setItem("chat", chat);
      follow.current = true;
      setTurns((prev) => [...prev, turn]);
      check();
      setDraft("");
      list();
    } catch (e) {
      if (e instanceof TypeError) {
        sessionStorage.setItem("chat", chat);
        setDraft("");
        setError(
          "Подтверждение потеряно. Обновите страницу и проверьте историю перед повтором.",
        );
      } else setError((e as Error).message);
      check();
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }
  async function stop() {
    stopWait(true);
    try {
      await api("stop/" + active, {});
    } catch {
      stopWait(false);
      setError("Не удалось остановить генерацию. Проверьте подключение к Codex.");
    }
  }
  const message = error || network;
  return (
    <div className="shell flex">
      {panel && (
        <button
          aria-label="Закрыть панель"
          className="shade"
          onClick={() => setPanel(false)}
        />
      )}
      <aside className={panel ? "open" : ""}>
        <div className="brand flex items-center">
          <Logo size={36} />
          Relay
          <button
            className="icon ml-auto"
            title="Свернуть панель"
            onClick={() => setPanel(false)}
          >
            <PanelLeft size={18} />
          </button>
        </div>
        <button className="new row" onClick={() => choose()}>
          <Plus size={19} />
          Новый чат
          <SquarePen className="ml-auto" size={16} />
        </button>
        <button
          className="row search"
          onClick={() => {
            search("");
            show("search");
          }}
        >
          <Search size={18} />
          Поиск чатов<kbd className="ml-auto">Ctrl K</kbd>
        </button>
        <div className="history flex-1 overflow-y-auto">
          <h3>История</h3>
          {!chats.length && <p>Здесь появятся ваши чаты</p>}
          {chats.map((c) => (
            <button
              key={c.id}
              title={c.title}
              onClick={() => choose(c.id)}
              className={"row " + (chat === c.id ? "selected" : "")}
            >
              <MessageSquare size={15} />
              <span className="truncate">
                {c.title}
                <small className="block text-left text-zinc-500 truncate">
                  {states[c.state]}
                </small>
              </span>
              {["pending", "streaming", "queued"].includes(c.state) && (
                <i className="dot ready" />
              )}
            </button>
          ))}
        </div>
        <button className="row settings" onClick={() => show("browser")}>
          <Users size={18} />
          Аккаунты
          <span className="ml-auto">
            {connected.length} / {accounts.length}
          </span>
        </button>
        <div className="profile flex items-center gap-3">
          <span>
            <Monitor size={18} />
          </span>
          <div>
            Этот компьютер<small>Только Codex CLI</small>
          </div>
          <LockKeyhole className="ml-auto" size={15} />
        </div>
      </aside>
      <main className="relative min-w-0 flex flex-col flex-1">
        <header className="flex items-center gap-3">
          {!panel && (
            <button
              className="icon"
              title="Открыть панель"
              onClick={() => setPanel(true)}
            >
              <PanelLeft size={20} />
            </button>
          )}
          <button
            className="model flex items-center gap-2"
            onClick={() => show("browser")}
          >
            Codex CLI
            <ChevronDown size={16} />
          </button>
          {title && <span className="title truncate">{title}</span>}
          <button
            className="status ml-auto flex items-center gap-2"
            onClick={() => show("browser")}
          >
            <i
              className={
                "dot " + (network ? "offline" : connected.length ? "ready" : "")
              }
            />
            {network
              ? "Нет связи"
              : connected.length
                ? "Аккаунты · " + connected.length
                : "Войти"}
          </button>
        </header>
        {!empty && (
          <div
            className="thread overflow-y-auto flex-1"
            ref={scroll}
            onScroll={(e) => {
              const el = e.currentTarget;
              follow.current =
                el.scrollHeight - el.scrollTop - el.clientHeight < 80;
              setScrolled(!follow.current);
            }}
          >
            <div className="column">
              {turns.map((t) => (
                <article key={t.id}>
                  <div className="bubble">{t.prompt}</div>
                  <div className="byline flex gap-2 items-center">
                    <Logo size={25} />
                    Codex CLI
                    <small className="text-zinc-400">{t.label}</small>
                    {t.transferred > 0 && (
                      <small
                        className="transfer-tag"
                        title="В этот аккаунт переданы пропущенные вопросы и ответы"
                      >
                        Контекст +{t.transferred}
                      </small>
                    )}
                  </div>
                  {t.omitted > 0 && (
                    <div className="notice">
                        Из-за размера часть истории сокращена. Затронуто пар
                        сообщений — {t.omitted}.
                    </div>
                  )}
                  {t.answer && <Answer text={t.answer} />}
                  {pending(t) ? (
                    <span className="writing">
                      {stopping
                        ? "Останавливаем…"
                        : t.state === "queued"
                          ? "В очереди"
                          : t.answer
                            ? "Печатает…"
                            : "Ожидание ответа…"}
                    </span>
                  ) : (
                    <div className="flex items-center gap-3 mt-2 text-xs text-zinc-400">
                      {t.answer && <CopyText text={t.answer} />}
                      {t.state === "stopped" && "Остановлено"}
                    </div>
                  )}
                  {t.error && (
                    <p role="alert" className="notice">
                      {t.error}
                    </p>
                  )}
                </article>
              ))}
            </div>
          </div>
        )}
        <div
          className={
            empty ? "welcome flex-1 flex flex-col overflow-y-auto" : "bottom"
          }
        >
          <div className="column relative">
            {empty && (
              <>
                <Wave />
                <h1>Что будем делать?</h1>
              </>
            )}
            {scrolled && !empty && (
              <button
                className="jump icon"
                onClick={toEnd}
                title="К последнему ответу"
              >
                <ArrowDown size={18} />
              </button>
            )}
            {message && (
              <div className="notice" role="alert">
                {message}
              </div>
            )}
            <div className={"composer " + (expanded ? "expanded" : "")}>
              <textarea
                ref={box}
                aria-label="Сообщение"
                rows={1}
                placeholder="Опишите задачу для Codex…"
                value={draft}
                maxLength={60000}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    send();
                  }
                }}
              />
              <div className="flex items-center gap-2">
                <button
                  className="source max-w-[50%] flex items-center gap-2"
                  onClick={() => show("browser")}
                >
                  <Shuffle size={16} />
                  <span className="truncate">
                    {connected.length > 1 ? "Общий контекст" : "Автоматически"}
                  </span>
                </button>
                <span className="flex-1" />
                {draft.length > 5000 && <small>{draft.length} / 60000</small>}
                <button
                  className="icon"
                  onClick={() => {
                    expand(!expanded);
                    box.current?.focus();
                  }}
                  title={expanded ? "Свернуть" : "Развернуть"}
                >
                  {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                </button>
                {active ? (
                  <button
                    aria-label="Остановить"
                    disabled={stopping}
                    className="send"
                    onClick={stop}
                  >
                    <Square size={15} fill="currentColor" />
                  </button>
                ) : (
                  <button
                    className="send"
                    aria-label="Отправить"
                    disabled={!draft.trim() || sending}
                    onClick={send}
                  >
                    <ArrowUp size={22} strokeWidth={2.4} />
                  </button>
                )}
              </div>
            </div>
            {empty && (
              <div className="chips flex flex-wrap justify-center gap-2">
                {starters.map(({ icon: Icon, label, value, color }) => (
                  <button
                    className="flex gap-2 items-center"
                    key={label}
                    onClick={() => {
                      setDraft((prev) => prev + value);
                      box.current?.focus();
                    }}
                  >
                    <Icon size={16} color={color} />
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <footer className="flex items-center justify-center gap-2">
          <LockKeyhole size={13} />
          Общий контекст для подключённых аккаунтов
          <button className="icon" title="Помощь" onClick={() => show("help")}>
            <CircleHelp size={17} />
          </button>
        </footer>
      </main>
      {dialog && (
        <div
          className="overlay flex items-center justify-center"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) show("");
          }}
        >
          <section role="dialog" aria-modal="true">
            <div className="flex items-center justify-between mb-4">
              <h2>
                {
                  {
                    browser: "Аккаунты ChatGPT",

                    search: "Поиск чатов",
                    settings: "Настройки",
                    help: "Как пользоваться Relay",
                  }[dialog]
                }
              </h2>
              <button className="icon" onClick={() => show("")} title="Закрыть">
                <X size={18} />
              </button>
            </div>
            {dialog === "search" ? (
              <>
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => search(e.target.value)}
                  placeholder="Название чата"
                />
                {chats
                  .filter((c) =>
                    c.title.toLowerCase().includes(query.toLowerCase()),
                  )
                  .map((c) => (
                    <button
                      key={c.id}
                      className="row"
                      onClick={() => choose(c.id)}
                    >
                      <MessageSquare size={16} />
                      <span className="truncate">{c.title}</span>
                    </button>
                  ))}
                {!chats.some((c) =>
                  c.title.toLowerCase().includes(query.toLowerCase()),
                ) && <p>Чаты не найдены</p>}
              </>
            ) : (
              <>
                {dialog === "help" && (
                  <>
                    <p>
                      Сообщения отправляются по очереди через ваши аккаунты в
                      Codex CLI. Relay хранит историю на этом компьютере и
                      передаёт следующему аккаунту пропущенные сообщения
                      текущего чата. Файлы и окружения Codex остаются
                      раздельными.
                    </p>
                    <p>
                      Enter отправляет запрос. Shift + Enter добавляет строку.
                      Ctrl + K открывает поиск, Ctrl + Shift + O создаёт чат.
                    </p>
                    <button className="primary" onClick={() => show("browser")}>
                      Аккаунты
                    </button>
                  </>
                )}
                {dialog === "browser" && (
                  <>
                    <p>
                      Войдите в свои аккаунты по одному. Relay будет чередовать
                      их с каждым сообщением, в том числе в одном чате.
                    </p>
                    <div className="account-list">
                      {accounts.map((p) => (
                        <div key={p.id} className="account">
                          <div className="flex items-center gap-3">
                            <span className="avatar">
                              <Users size={17} />
                            </span>
                            <div className="min-w-0 flex-1">
                              <strong className="block truncate">
                                {p.label}
                              </strong>
                              <div className="flex items-center gap-2 text-xs mt-1 text-zinc-400">
                                <i
                                  className={
                                    "dot " + (p.enabled ? "ready" : p.state)
                                  }
                                />
                                {p.active
                                  ? "Отвечает"
                                  : p.enabled
                                    ? "В сети"
                                    : labels[p.state] || "Ожидание"}
                                {p.assigned > 0 && " · Запросов " + p.assigned}
                              </div>
                            </div>
                            {working === p.id ? (
                              <LoaderCircle
                                className="animate-spin"
                                size={16}
                              />
                            ) : (
                              <button
                                disabled={!!working || !!p.active || p.state==="opening"}
                                onClick={() =>
                                  manage(p.id, p.enabled || p.state==="login" ? "pause" : "open")
                                }
                              >
                                {p.enabled
                                  ? "Пауза"
                                  : p.state === "login"
                                    ? "Отмена"
                                    : p.state === "paused"
                                      ? "Вернуть"
                                      : "Войти"}
                              </button>
                            )}
                          </div>
                          {p.message && !p.enabled && <p>{p.message}</p>}
                        </div>
                      ))}
                    </div>
                    {warning && (
                      <div className="notice" role="alert">
                        {warning}
                      </div>
                    )}
                    <button
                      className="primary w-full mt-4"
                      disabled={!!network || !!working || accounts.some(p=>["opening","login"].includes(p.state))}
                      onClick={() => manage("", "open")}
                    >
                      {working === "add" ? (
                        <LoaderCircle className="animate-spin" size={16} />
                      ) : (
                        <Plus size={17} />
                      )}
                      Добавить аккаунт
                    </button>
                    <p className="sharing-note">
                      Только Codex CLI. Все подключённые аккаунты могут получить
                      текст текущей переписки. Входите только в свои аккаунты с
                      подходящими правами.
                    </p>
                  </>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

