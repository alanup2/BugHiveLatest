import { useState } from 'react';
import { useAuth } from '../context/AuthContext';

export function Settings() {
  const { user } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [saved, setSaved] = useState(false);

  const handleSave = (e) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Settings</h1>
      </div>

      <div className="detail-card" style={{ maxWidth: '500px' }}>
        <h2>Profile Settings</h2>
        <form onSubmit={handleSave}>
          <div className="form-group">
            <label>Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label>Email</label>
            <input type="email" value={user?.email || ''} disabled />
          </div>
          <div className="form-group">
            <label>Role</label>
            <input type="text" value={user?.role || ''} disabled style={{ textTransform: 'capitalize' }} />
          </div>
          <button type="submit" className="btn btn-primary">
            {saved ? 'Saved!' : 'Save Changes'}
          </button>
        </form>
      </div>

      <div className="detail-card" style={{ maxWidth: '500px', marginTop: '20px' }}>
        <h2>Extension Setup</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '16px', fontSize: '14px' }}>
          To capture feedback from websites, install the Chrome extension:
        </p>
        <ol style={{ color: 'var(--text-secondary)', fontSize: '14px', paddingLeft: '20px', lineHeight: '2' }}>
          <li>Open Chrome and navigate to <strong>Extensions → Manage Extensions</strong></li>
          <li>Enable <strong>Developer mode</strong> (top right)</li>
          <li>Click <strong>Load unpacked</strong> and select the <code>extension</code> folder</li>
          <li>Click the BugHive icon in Chrome to log in and start capturing feedback</li>
        </ol>
      </div>
    </div>
  );
}
