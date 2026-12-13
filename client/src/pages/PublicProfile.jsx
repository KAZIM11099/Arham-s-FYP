import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Alert from '../components/Alert'
import EmptyState from '../components/EmptyState'
import Loader from '../components/Loader'
import Pagination from '../components/Pagination'
import TrustBadge from '../components/TrustBadge'
import { received } from '../services/reviews'
import { publicProfile } from '../services/users'
import { formatDate } from '../utils/format'

function PublicProfile() {
  const { id } = useParams()
  const [page, setPage] = useState(1)
  const [request, setRequest] = useState({
    id: null,
    page: null,
    profile: null,
    reviews: null,
    error: '',
  })

  useEffect(() => {
    let active = true
    Promise.all([
      publicProfile(id),
      received(id, { page, limit: 10 }),
    ])
      .then(([profile, reviews]) => {
        if (active) setRequest({ id, page, profile, reviews, error: '' })
      })
      .catch((error) => {
        if (active) setRequest({ id, page, profile: null, reviews: null, error: error.message })
      })

    return () => {
      active = false
    }
  }, [id, page])

  const loading = request.id !== id || request.page !== page
  const profile = loading ? null : request.profile
  const reviews = loading ? null : request.reviews
  const error = loading ? '' : request.error

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="page-kicker">Community profile</p>
          <h1>Public Profile</h1>
          <p>Review this person's trust profile and feedback from completed payments.</p>
        </div>
        <Link className="button button-secondary" to="/dashboard">Back to dashboard</Link>
      </header>

      {loading ? (
        <Loader label="Loading public profile…" />
      ) : error ? (
        <section className="card"><Alert type="error">{error}</Alert></section>
      ) : !profile || !reviews ? (
        <section className="card">
          <EmptyState title="Profile not found">This profile may no longer be available.</EmptyState>
        </section>
      ) : (
        <>
          <section className="card public-profile-card">
            <div className="public-profile-person">
              <p className="eyebrow">Receiver profile</p>
              <h2>{profile.name}</h2>
              <p className="muted">Member since {formatDate(profile.memberSince)}</p>
            </div>
            <TrustBadge score={profile.trustScore} level={profile.trustLevel} size="large" />
            <div className="public-rating-summary">
              <strong>{reviews.summary.averageRating.toFixed(1)} / 5</strong>
              <span>{reviews.summary.count} {reviews.summary.count === 1 ? 'review' : 'reviews'}</span>
            </div>
          </section>

          <section className="card public-reviews-card">
            <div className="card-heading">
              <div>
                <h2>Reviews received</h2>
                <p>Feedback from people who completed a payment with {profile.name}.</p>
              </div>
            </div>
            {reviews.items.length === 0 ? (
              <EmptyState title="No reviews yet">Reviews will appear here after completed payments.</EmptyState>
            ) : (
              <>
                <div className="public-review-list">
                  {reviews.items.map((review) => (
                    <article className="public-review" key={review._id}>
                      <div className="public-review-heading">
                        <strong>{review.reviewerName}</strong>
                        <span className="review-rating">{review.rating} / 5 stars</span>
                      </div>
                      <time dateTime={review.createdAt}>{formatDate(review.createdAt)}</time>
                      {review.comment && <p>{review.comment}</p>}
                    </article>
                  ))}
                </div>
                <Pagination
                  page={page}
                  totalPages={reviews.pagination.totalPages}
                  onPageChange={setPage}
                  disabled={loading}
                />
              </>
            )}
          </section>
        </>
      )}
    </div>
  )
}

export default PublicProfile
