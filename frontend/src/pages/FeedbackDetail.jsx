import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { feedback, projects, users } from '../api/client';

export function FeedbackDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState({ feedback: null, comments: [], projects: [], users: [] });
  const [loading, setLoading] = useState(true);
  const [newComment, setNewComment] = useState('');
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    loadData();
  }, [id]);

  const loadData = async () => {
    try {
      const [feedbackData, projectsData, usersData] = await Promise.all([
        feedback.get(id),
        projects.list(),
        users.list().catch(() => ({ users: [] }))
      ]);
      setData({
        feedback: feedbackData.feedback,
        comments: feedbackData.feedback.comments || [],
        projects: projectsData.projects,
        users: usersData.users || []
      });
    } catch (err) {
      console.error(err);
      navigate('/');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdate = async (field, value) => {
    setUpdating(true);
    try {
      const result = await feedback.update(id, { [field]: value });
      setData(prev => ({ ...prev, feedback: result.feedback }));
    } catch (err) {
      console.error(err);
    } finally {
      setUpdating(false);
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!newComment.trim()) return;
    
    try {
      const result = await feedback.addComment(id, newComment);
      setData(prev => ({
        ...prev,
        comments: [...prev.comments, result.comment]
      }));
      setNewComment('');
    } catch (err) {
      console.error(err);
    }
  };

  if (loading) {
    return <div className="empty-state"><p>Loading...</p></div>;
  }

  const f = data.feedback;

  return (
    <div>
      <div className="page-header">
        <button className="btn btn-ghost" onClick={() => navigate('/')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="18" height="18">
            <polyline points="15,18 9,12 15,6"/>
          </svg>
          Back
        </button>
      </div>

      <div className="detail-layout">
        <div className="screenshot-panel">
          <div className="screenshot-header">
            <span style={{ fontWeight: 600 }}>{f.projectName}</span>
            <a href={f.pageUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-secondary">
              Open Page
            </a>
          </div>
          <div className="screenshot-container">
            {f.screenshotPath ? (
              <>
                <img src={f.screenshotPath} alt="Screenshot" />
                {f.clickX && f.clickY && (
                  <div
                    className="screenshot-marker"
                    style={{ left: f.clickX, top: f.clickY }}
                  />
                )}
              </>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--text-secondary)' }}>
                No screenshot available
              </div>
            )}
          </div>
        </div>

        <div className="detail-panel">
          <div className="detail-card">
            <div className="detail-field">
              <label>Status</label>
              <select
                value={f.status}
                onChange={(e) => handleUpdate('status', e.target.value)}
                disabled={updating}
              >
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="closed">Closed</option>
              </select>
            </div>

            <div className="detail-field">
              <label>Assignee</label>
              <select
                value={f.assigneeId || ''}
                onChange={(e) => handleUpdate('assigneeId', e.target.value || null)}
                disabled={updating}
              >
                <option value="">Unassigned</option>
                {data.users.map(u => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </select>
            </div>

            <div className="detail-field">
              <label>Title</label>
              <input
                type="text"
                value={f.title}
                onChange={(e) => handleUpdate('title', e.target.value)}
                disabled={updating}
              />
            </div>

            <div className="detail-field">
              <label>Description</label>
              <textarea
                value={f.description || ''}
                onChange={(e) => handleUpdate('description', e.target.value)}
                disabled={updating}
              />
            </div>
          </div>

          <div className="detail-card">
            <h2>Details</h2>
            <div className="meta-list">
              <div className="meta-item">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/>
                  <circle cx="12" cy="7" r="4"/>
                </svg>
                <span>Reported by</span>
                <strong>{f.authorName}</strong>
              </div>
              <div className="meta-item">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
                  <line x1="16" y1="2" x2="16" y2="6"/>
                  <line x1="8" y1="2" x2="8" y2="6"/>
                  <line x1="3" y1="10" x2="21" y2="10"/>
                </svg>
                <span>Date</span>
                <strong>{new Date(f.createdAt).toLocaleString()}</strong>
              </div>
              <div className="meta-item">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10"/>
                  <line x1="2" y1="12" x2="22" y2="12"/>
                  <path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/>
                </svg>
                <span>URL</span>
                <strong>{f.pageUrl}</strong>
              </div>
              <div className="meta-item">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="2" y="3" width="20" height="14" rx="2" ry="2"/>
                  <line x1="8" y1="21" x2="16" y2="21"/>
                  <line x1="12" y1="17" x2="12" y2="21"/>
                </svg>
                <span>Device</span>
                <strong>{f.deviceInfo || 'Unknown'}</strong>
              </div>
              <div className="meta-item">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                </svg>
                <span>Browser</span>
                <strong>{f.browserInfo || 'Unknown'}</strong>
              </div>
            </div>
          </div>

          <div className="detail-card">
            <h2>Comments ({data.comments.length})</h2>
            <div className="comments-section">
              {data.comments.length === 0 ? (
                <p style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>No comments yet</p>
              ) : (
                data.comments.map(comment => (
                  <div key={comment.id} className="comment">
                    <div className="comment-header">
                      <span className="comment-author">{comment.authorName}</span>
                      <span className="comment-time">
                        {new Date(comment.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="comment-content">{comment.content}</div>
                  </div>
                ))
              )}
            </div>
            <form className="comment-form" onSubmit={handleAddComment}>
              <textarea
                placeholder="Add a comment..."
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                rows={3}
              />
              <button type="submit" className="btn btn-primary btn-sm">
                Add Comment
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
