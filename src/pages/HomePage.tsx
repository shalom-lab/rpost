import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import ArticlePreview from "../components/ArticlePreview";
import { CONTENT_INDEX_CACHE_KEY, type Article, fetchIndex } from "../lib/content";
import { CACHE_UPDATED } from "../lib/local-cache";
import { fetchWeChatPostStates, type WeChatPostState, type WeChatPostStatus } from "../lib/wechat-posts";

type LibraryStatus = WeChatPostStatus | "全部";
const STATUSES: LibraryStatus[] = ["全部", "未上传", "已上传", "已发表"];

function categoryClass(slug: string | undefined): string {
  const key = String(slug || "").trim();
  if (!key) return "cat-other";
  return `cat-${key}`;
}

export default function HomePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [articles, setArticles] = useState<Article[]>([]);
  const [postStates, setPostStates] = useState<WeChatPostState[]>([]);
  const [query, setQuery] = useState("");
  const [categoriesSelected, setCategoriesSelected] = useState<string[]>([]);
  const [activeStatus, setActiveStatus] = useState<LibraryStatus>("全部");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  const selectedId = searchParams.get("id") || "";

  const [mobile, setMobile] = useState(() => window.matchMedia("(max-width: 900px)").matches);
  const reading = mobile && Boolean(selectedId);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 900px)");
    const onChange = () => setMobile(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  const listPosition = useRef(0);

  useLayoutEffect(() => {
    if (mobile) {
      window.scrollTo(0, reading ? 0 : listPosition.current);
    }
  }, [mobile, reading]);

  useEffect(() => {
    let cancelled = false;
    let generation = 0;
    async function loadArticles() {
      const current = ++generation;
      try {
        const [index, states] = await Promise.all([fetchIndex(), fetchWeChatPostStates().catch(() => [])]);
        if (!cancelled && current === generation) {
          setArticles(index.articles.filter((article) => article.qmd));
          setPostStates(states);
          setError("");
        }
      } catch (reason) {
        if (!cancelled && current === generation) setError(reason instanceof Error ? reason.message : "无法加载文章。");
      } finally {
        if (!cancelled && current === generation) setLoading(false);
      }
    }
    void loadArticles();
    function onCache(event: Event) {
      const key = (event as CustomEvent<{ key?: string }>).detail?.key;
      if (key === CONTENT_INDEX_CACHE_KEY) void loadArticles();
    }
    window.addEventListener(CACHE_UPDATED, onCache);
    window.addEventListener("focus", loadArticles);
    return () => {
      cancelled = true;
      window.removeEventListener(CACHE_UPDATED, onCache);
      window.removeEventListener("focus", loadArticles);
    };
  }, []);

  const categories = useMemo(() => {
    const unique = new Map<string, string>();
    for (const article of articles) {
      if (article.category) unique.set(article.categorySlug || article.category, article.category);
    }
    return [...unique.entries()];
  }, [articles]);

  const statusById = useMemo(() => new Map(postStates.map((state) => [state.id, state.status])), [postStates]);
  const statusCounts = useMemo(() => STATUSES.map((status) => ({
    status,
    count: status === "全部" ? articles.length : articles.filter((article) => statusById.get(article.id) === status).length,
  })), [articles, statusById]);

  const visible = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return articles.filter((article) => {
      if (activeStatus !== "全部" && statusById.get(article.id) !== activeStatus) return false;
      if (categoriesSelected.length && !categoriesSelected.includes(article.categorySlug || article.category)) return false;
      if (!keyword) return true;
      return [article.title, article.description, article.category, ...article.tags]
        .join(" ")
        .toLowerCase()
        .includes(keyword);
    });
  }, [articles, statusById, activeStatus, categoriesSelected, query]);

  const activeId = visible.some((item) => item.id === selectedId) ? selectedId : visible[0]?.id || "";

  useEffect(() => {
    if (loading || error || mobile || activeId === selectedId) return;
    if (selectedId && !articles.some((item) => item.id === selectedId)) return;
    setSearchParams(activeId ? { id: activeId } : {}, { replace: true });
  }, [loading, error, mobile, articles, activeId, selectedId, setSearchParams]);

  function toggleCategory(slug: string) {
    setCategoriesSelected((current) => current.includes(slug)
      ? current.filter((value) => value !== slug)
      : [...current, slug]);
    if (listRef.current) listRef.current.scrollTop = 0;
  }

  function selectStatus(status: LibraryStatus) {
    setActiveStatus(status);
    if (listRef.current) listRef.current.scrollTop = 0;
  }

  function selectArticle(id: string) {
    if (mobile) {
      listPosition.current = window.scrollY;
      setSearchParams({ id });
      return;
    }
    setSearchParams({ id }, { replace: true });
    window.scrollTo(0, 0);
  }

  return (
    <div className={reading ? "library-split reading" : "library-split"}>
      <aside className="library-pane" aria-label="文章列表">
        <div className="library-status-tabs" role="tablist" aria-label="公众号文章状态">
          {statusCounts.map(({ status, count }) => (
            <button
              key={status}
              id={`library-tab-${status}`}
              type="button"
              role="tab"
              aria-selected={activeStatus === status}
              aria-controls="library-article-list"
              tabIndex={activeStatus === status ? 0 : -1}
              onClick={() => selectStatus(status)}
              onKeyDown={(event) => {
                if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                event.preventDefault();
                const index = STATUSES.indexOf(status);
                const next = STATUSES[(index + (event.key === "ArrowRight" ? 1 : -1) + STATUSES.length) % STATUSES.length];
                selectStatus(next);
                document.getElementById(`library-tab-${next}`)?.focus();
              }}
            >
              {status}<span className="library-tab-count">{count}</span>
            </button>
          ))}
        </div>
        <details className="library-filter-panel">
          <summary>
            <span>搜索与分类</span>
            {(query.trim() || categoriesSelected.length > 0) && (
              <small>{[query.trim() && "已搜索", categoriesSelected.length > 0 && `已选 ${categoriesSelected.length} 类`].filter(Boolean).join(" · ")}</small>
            )}
          </summary>
          <section className="library-tools" aria-label="文章筛选">
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                if (listRef.current) listRef.current.scrollTop = 0;
              }}
              placeholder="搜索标题、摘要或标签…"
              aria-label="搜索文章"
            />
            <div className="library-category-tags" role="group" aria-label="按分类筛选，可多选">
              {categories.map(([slug, name]) => (
                <button
                  key={slug}
                  type="button"
                  className={`library-category-tag ${categoryClass(slug)}`}
                  aria-pressed={categoriesSelected.includes(slug)}
                  onClick={() => toggleCategory(slug)}
                >
                  {name}
                </button>
              ))}
            </div>
          </section>
        </details>

        {loading && <p className="reader-state">正在加载文章…</p>}
        {error && <p className="reader-state error">{error}</p>}
        {!loading && !error && !visible.length && (
          <p className="reader-state">没有匹配的文章。</p>
        )}

        <div ref={listRef} className="article-list compact" id="library-article-list" role="tabpanel" aria-labelledby={`library-tab-${activeStatus}`}>
          {visible.map((article) => {
            const active = article.id === activeId;
            const cat = categoryClass(article.categorySlug || article.category);
            return (
              <div
                className={`article-card ${cat}${active ? " active" : ""}`}
                key={article.id}
              >
                <button
                  type="button"
                  className="article-card-main"
                  onClick={() => selectArticle(article.id)}
                >
                  <div className="article-meta">
                    <span>{article.date || article.id}</span>
                    {!statusById.has(article.id) && <span>状态待同步</span>}
                    {article.categorySlug && <span title={article.category}>{article.categorySlug}</span>}
                  </div>
                  <h2 title={article.title}>{article.title}</h2>
                </button>
              </div>
            );
          })}
        </div>

      </aside>

      <section className="library-detail" aria-label="文章预览">
        <button className="mobile-back" onClick={() => setSearchParams({}, { replace: true })}>
          ← 返回文章列表
        </button>
        {mobile && !reading ? null : activeId ? (
          <ArticlePreview articleId={reading ? selectedId : activeId} showOpenPage />
        ) : (
          <p className="reader-state">从左侧点一篇文章预览。</p>
        )}
      </section>
    </div>
  );
}
