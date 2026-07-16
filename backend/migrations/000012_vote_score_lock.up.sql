-- Concurrency fix for recompute_vote_score (spec 01 §5, M4 exit criterion).
-- The single-statement recount kept its snapshot while blocked on a concurrent
-- voter's row lock (READ COMMITTED + EvalPlanQual re-uses the statement snapshot
-- for subqueries), so two simultaneous votes could commit a stale sum. Taking the
-- row lock in a separate statement first means the recount statement's snapshot is
-- created after the competing transaction committed — the sum is always current.

CREATE OR REPLACE FUNCTION recompute_vote_score() RETURNS trigger AS $$
DECLARE
    t votable_type;
    vid UUID;
BEGIN
    IF TG_OP = 'DELETE' THEN t := OLD.votable_type; vid := OLD.votable_id;
    ELSE t := NEW.votable_type; vid := NEW.votable_id; END IF;

    IF t = 'post' THEN
        PERFORM 1 FROM community_posts WHERE id = vid FOR UPDATE;
        UPDATE community_posts SET score =
            COALESCE((SELECT sum(value) FROM votes WHERE votable_type='post' AND votable_id=vid), 0)
        WHERE id = vid;
    ELSIF t = 'comment' THEN
        PERFORM 1 FROM comments WHERE id = vid FOR UPDATE;
        UPDATE comments SET score =
            COALESCE((SELECT sum(value) FROM votes WHERE votable_type='comment' AND votable_id=vid), 0)
        WHERE id = vid;
    ELSIF t = 'material' THEN
        PERFORM 1 FROM course_materials WHERE id = vid FOR UPDATE;
        UPDATE course_materials SET score =
            COALESCE((SELECT sum(value) FROM votes WHERE votable_type='material' AND votable_id=vid), 0)
        WHERE id = vid;
    END IF;
    RETURN NULL;
END $$ LANGUAGE plpgsql;
