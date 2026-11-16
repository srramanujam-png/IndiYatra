import { useState, useEffect, useContext } from "react";
import { supabase, logoUrl } from "../lib/supabase";
import { globalStyles } from "../styles/global";
import PageHeader from "../components/PageHeader";
import { SkeletonCourseGrid } from "../components/Skeletons";
import { FALLBACK } from "../config/appStrings";
import { AuthContext } from "../contexts/AuthContext";
import { useEntityPreview } from "../components/EntityPreview";
import styles from "./HomePage.css?raw";



const BENEFITS = [
  {
    icon: "📱",
    title: "Sync across devices",
    desc: "Your progress, bookmarks and Dharma Points follow you everywhere you go.",
  },
  {
    icon: "✶",
    title: "Earn Dharma Points & grow your Forest",
    desc: "Complete lessons to earn sacred tokens and watch your personal forest grow.",
  },
  {
    icon: "🔖",
    title: "Bookmark lessons & themes",
    desc: "Save anything you want to revisit — modules, lessons, or themes — in one place.",
  },
];

export default function HomePage({
  onCourseClick, 
  onDiscover, 
  bookmarks = new Set(), onToggleBookmark,
}) {
  const { onSignIn, user } = useContext(AuthContext);
  const isGuest = !user || user.is_anonymous;
  const { openPreview } = useEntityPreview();

  const [courses, setCourses]               = useState([]);
  const [assets, setAssets]                 = useState({});
  const [learnersByCourse, setLearnersByCourse] = useState(new Map());
  const [loading, setLoading]               = useState(true);

  useEffect(() => {
    async function load() {
      const [courseData, assetData, learnerData] = await Promise.all([
        supabase("courses", "?select=*&order=sort_order"),
        supabase("asset_library", "?select=*"),
        supabase("rpc/get_course_learner_counts", ""),
      ]);
      const assetMap = {};
      (assetData || []).forEach(a => { assetMap[a.asset_id] = a; });
      setCourses(courseData || []);
      setAssets(assetMap);
      const learnersMap = new Map((learnerData || []).map(r => [r.course_id, r.learner_count]));
      setLearnersByCourse(learnersMap);
      setLoading(false);
    }
    load();
  }, []);

  return (
    <>
      <style>{globalStyles + styles}</style>
      <PageHeader />

      {isGuest && <section className="hp-hero">
        <div className="hp-hero-inner">
          <div>
            <div className="hp-welcome-label">Welcome back</div>
            <h1 className="hp-headline">Continue your<br />Yatra</h1>
            <p className="hp-subline">
              Sign in to save your progress, earn Dharma Points, and grow your
              sacred forest — or keep exploring as a guest.
            </p>
            <div className="hp-cta-row">
              <button className="btn-primary btn-saffron" onClick={onSignIn}>Sign In →</button>
              <button className="btn-primary btn-heritage" onClick={onDiscover}>Continue as Guest</button>
            </div>
            <p className="hp-guest-note">
              Already exploring? Sign in and pick up right where you left off.
            </p>
          </div>

          <div className="hp-benefits">
            {BENEFITS.map((b, i) => (
              <div className="hp-benefit-card" key={i}>
                <div className="hp-benefit-icon">{b.icon}</div>
                <div>
                  <div className="hp-benefit-title">{b.title}</div>
                  <div className="hp-benefit-desc">{b.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>}

      <section className="hp-panel">
        <div className="hp-panel-inner">
          <div className="hp-panel-header">
            <div className="hp-panel-heading">Explore Courses</div>
            <div className="hp-panel-sub">Click any course to start exploring</div>
          </div>
          {loading ? <SkeletonCourseGrid count={4} /> : (
            <div className="hp-cards-grid">
              {courses.map((course, i) => {
                const asset    = assets[course.asset_id];
                const learners = learnersByCourse.get(course.course_id);
                const openThisPreview = () => openPreview({
                  type: "course",
                  id: course.course_id,
                  title: course.course_name || FALLBACK.courseName,
                  desc: course.description || "",
                  image: asset?.file_path,
                  bookmarked: bookmarks.has("course:" + course.course_id),
                  onToggleBookmark: () => onToggleBookmark && onToggleBookmark("course", course.course_id, course.course_name),
                  onPlay: () => onCourseClick(course),
                  playLabel: "Explore",
                });
                return (
                  <div
                    className="hp-course-card unified-grid-card"
                    key={course.course_id}
                    style={{ animationDelay: `${i * 0.08}s` }}
                    onClick={openThisPreview}
                  >
                    <div className="hp-card-img">
                      {asset
                        ? <img
                            src={asset.file_path}
                            alt={asset.alt_text || course.course_name}
                            onError={e => { e.target.src = logoUrl; }}
                          />
                        : <div className="hp-card-placeholder">🪔</div>
                      }
                      <div className="hp-card-overlay" />
                      <div className="hp-card-num">Course {course.course_number}</div>
                    </div>
                    <div className="hp-card-body">
                      <div className="hp-card-title">
                        {course.course_name || FALLBACK.courseName}
                      </div>
                      <div className="hp-card-meta">
                        {course.snippet_count != null && (
                          <span>📖 {course.snippet_count} stories</span>
                        )}
                        {learners != null && (
                          <span>👥 {learners.toLocaleString()}</span>
                        )}
                      </div>
                    </div>
                    <div className="hp-card-footer" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <button
                        className="hp-card-cta"
                        onClick={e => { e.stopPropagation(); onCourseClick(course); }}
                      >
                        Explore →
                      </button>
                      <button
                        title={bookmarks.has("course:" + course.course_id) ? "Remove bookmark" : "Bookmark course"}
                        onClick={e => { e.stopPropagation(); onToggleBookmark && onToggleBookmark("course", course.course_id, course.course_name); }}
                        style={{
                          background: "none", border: "none", cursor: "pointer", padding: "4px 6px", borderRadius: 8,
                          color: bookmarks.has("course:" + course.course_id) ? "var(--color-accent)" : "var(--color-text-muted)",
                        }}
                      >
                        <svg width="19" height="19" viewBox="0 0 24 24" fill={bookmarks.has("course:" + course.course_id) ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

    </>
  );
}
