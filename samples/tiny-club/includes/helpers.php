<?php

/** Stops the request unless the member owns this club card. */
function tiny_require_owner(int $card) {
    if (!$card || (int) get_post_field('post_author', $card) !== get_current_user_id()) {
        wp_send_json_error('This is not your card', 403);
    }
}

function tiny_folder(): string {
    return wp_upload_dir()['basedir'] . '/tiny-club/';
}
