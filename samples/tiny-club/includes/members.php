<?php

// Members can change their own profile.
add_action('wp_ajax_tiny_save_profile', 'tiny_save_profile');
function tiny_save_profile() {
    check_ajax_referer('tiny');
    $fields = array_map('sanitize_text_field', wp_unslash((array) ($_POST['fields'] ?? [])));
    wp_update_user(array_merge($fields, ['ID' => get_current_user_id()]));
    wp_send_json_success();
}

// Members can see their own card.
add_action('wp_ajax_tiny_show_card', 'tiny_show_card');
function tiny_show_card() {
    $card = (int) ($_GET['card'] ?? 0);
    tiny_require_owner($card);
    wp_send_json_success(get_post_meta($card, 'tiny_card', true));
}

// Members can print their receipt.
add_action('wp_ajax_tiny_show_receipt', 'tiny_show_receipt');
function tiny_show_receipt() {
    check_ajax_referer('tiny');
    $receipt = (int) ($_GET['receipt'] ?? 0);
    wp_send_json_success([
        'name'    => get_post_meta($receipt, 'tiny_name', true),
        'address' => get_post_meta($receipt, 'tiny_address', true),
        'paid'    => get_post_meta($receipt, 'tiny_paid', true),
    ]);
}
