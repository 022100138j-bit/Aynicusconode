CREATE TABLE provider_requests (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    pending_user_id BIGINT UNSIGNED NULL,
    state ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    requested_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    decided_at DATETIME(3) NULL,
    decided_by_id BIGINT UNSIGNED NULL,
    reason VARCHAR(500) NULL,

    PRIMARY KEY (id),
    UNIQUE INDEX provider_requests_pending_user_id_key (pending_user_id),
    INDEX provider_requests_user_id_id_idx (user_id, id),
    INDEX provider_requests_state_id_idx (state, id),
    INDEX provider_requests_decided_by_id_idx (decided_by_id),

    CONSTRAINT provider_requests_user_id_fkey
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT provider_requests_decided_by_id_fkey
        FOREIGN KEY (decided_by_id) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT provider_requests_state_check CHECK (
        (state = 'PENDING'
            AND pending_user_id IS NOT NULL AND pending_user_id = user_id
            AND decided_at IS NULL AND decided_by_id IS NULL AND reason IS NULL)
        OR
        (state IN ('APPROVED', 'REJECTED') AND pending_user_id IS NULL AND decided_at IS NOT NULL)
    )
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
