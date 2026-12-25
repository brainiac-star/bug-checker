<?php

// Visitors can leave a message, and the wall shows the newest ones.
add_action('wp_ajax_nopriv_tiny_post_message', 'tiny_post_message');
add_action('wp_ajax_tiny_post_message', 'tiny_post_message');
function tiny_post_message() {
    $messages = get_option('tiny_wall', []);
    $messages[] = [
        'name' => sanitize_text_field(wp_unslash($_POST['name'] ?? '')),
        'site' => sanitize_text_field(wp_unslash($_POST['site'] ?? '')),
        'text' => wp_kses(wp_unslash($_POST['text'] ?? ''), ['b' => [], 'i' => []]),
    ];
    update_option('tiny_wall', array_slice($messages, -20));
    wp_send_json_success();
}

add_shortcode('tiny_wall', 'tiny_wall');
function tiny_wall() {
    $html = '<ul class="tiny-wall">';
    foreach (get_option('tiny_wall', []) as $message) {
        $html .= '<li><a href="' . $message['site'] . '">' . esc_html($message['name']) . '</a>: ' . $message['text'] . '</li>';
    }
    return $html . '</ul>';
}
