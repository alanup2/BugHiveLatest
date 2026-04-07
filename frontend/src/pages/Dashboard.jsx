import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { feedback, projects } from '../api/client';

export function Dashboard() {
  const [data, setData] = useState({ feedback: [], stats: null, projects: [] });
  const [filters, setFilters] = useState({ status: 'all', projectId: '', search: '' });
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    loadData();
  }, [filters, pagination.page]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [feedbackData, statsData, projectsData] = await Promise.all([
        feedback.list({ ...filters, page: pagination.page }),
        feedback.stats(),
        projects.list()
      ]);
      setData({
        feedback: feedbackData.feedback,
        stats: statsData.stats,
        projects: projectsData.projects
      });
      setPagination(prev => ({ ...prev, ...feedbackData.pagination }));
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleFilterChange = (key, value) => {
    setFilters(prev => ({ ...prev, [key]: value }));
    setPagination(prev => ({ ...prev, page: 1 }));
  };

  const formatDate = (dateStr) => {
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric'
    });
  };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Dashboard</h1>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon total">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
              <polyline points="14,2 14,8 20,8"/>
            </svg>
          </div>
          <div className="stat-info">
            <h3>{data.stats?.total || 0}</h3>
            <p>Total Issues</p>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon open">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10"/>
              <line x1="12" y1="8" x2="12" y2="12"/>
              <line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
          </div>
          <div className="stat-info">
            <h3>{data.stats?.open || 0}</h3>
            <p>Open</p>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon in-progress">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10"/>
              <polyline points="12,6 12,12 16,14"/>
            </svg>
          </div>
          <div className="stat-info">
            <h3>{data.stats?.inProgress || 0}</h3>
            <p>In Progress</p>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon resolved">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M22 11.08V12a10 10 0 11-5.93-9.14"/>
              <polyline points="22,4 12,14.01 9,11.01"/>
            </svg>
          </div>
          <div className="stat-info">
            <h3>{data.stats?.completed || 0}</h3>
            <p>Completed</p>
          </div>
        </div>
      </div>

      <div className="filters-bar">
        <select
          value={filters.status}
          onChange={(e) => handleFilterChange('status', e.target.value)}
        >
          <option value="all">All Status</option>
          <option value="open">Open</option>
          <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
          <option value="closed">Closed</option>
        </select>

        <select
          value={filters.projectId}
          onChange={(e) => handleFilterChange('projectId', e.target.value)}
        >
          <option value="">All Projects</option>
          {data.projects.map(p => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>

        <input
          type="text"
          placeholder="Search feedback..."
          value={filters.search}
          onChange={(e) => handleFilterChange('search', e.target.value)}
        />
      </div>

      {loading ? (
        <div className="empty-state">
          <p>Loading...</p>
        </div>
      ) : data.feedback.length === 0 ? (
        <div className="empty-state">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
            <polyline points="14,2 14,8 20,8"/>
          </svg>
          <h3>No feedback yet</h3>
          <p>Use the Chrome extension to capture feedback from your websites.</p>
        </div>
      ) : (
        <>
          <div className="feedback-grid">
            {data.feedback.map(item => (
              <div
                key={item.id}
                className="feedback-card"
                onClick={() => navigate(`/feedback/${item.id}`)}
              >
                <div className="feedback-thumbnail">
                  {item.screenshotPath ? (
                    <img src={item.screenshotPath} alt="Screenshot" />
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--text-secondary)' }}>
                      No screenshot
                    </div>
                  )}
                  {item.clickX && item.clickY && (
                    <div
                      className="feedback-marker"
                      style={{
                        left: `${(item.clickX / (item.screenshotPath ? 800 : 100)) * 100}%`,
                        top: `${(item.clickY / (item.screenshotPath ? 600 : 100)) * 100}%`
                      }}
                    />
                  )}
                </div>
                <div className="feedback-content">
                  <span className={`feedback-type ${item.type}`}>{item.type}</span>
                  <h3 className="feedback-title">{item.title}</h3>
                  <div className="feedback-meta">
                    <span className="feedback-project">{item.projectName}</span>
                    <span className={`status-badge ${item.status}`}>
                      {item.status.replace('_', ' ')}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {pagination.pages > 1 && (
            <div className="pagination">
              <button
                disabled={pagination.page === 1}
                onClick={() => setPagination(prev => ({ ...prev, page: prev.page - 1 }))}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
                  <polyline points="15,18 9,12 15,6"/>
                </svg>
              </button>
              {Array.from({ length: pagination.pages }, (_, i) => i + 1).map(page => (
                <button
                  key={page}
                  className={page === pagination.page ? 'active' : ''}
                  onClick={() => setPagination(prev => ({ ...prev, page }))}
                >
                  {page}
                </button>
              ))}
              <button
                disabled={pagination.page === pagination.pages}
                onClick={() => setPagination(prev => ({ ...prev, page: prev.page + 1 }))}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
                  <polyline points="9,18 15,12 9,6"/>
                </svg>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
