package com.xebia.userservice.security;

import java.security.SecureRandom;

/**
 * Self-service recovery code generator (ADMIN accounts only).
 *
 * Format: 15 characters in XXXXX-XXXXX-XXXXX groups. The alphabet excludes
 * the ambiguous characters I, L, O and 1, so codes can be read aloud or typed
 * by hand without confusion ({@code SecureRandom} only — never
 * {@code Math.random}). The plaintext exists EXACTLY ONCE — in the issuing
 * API response (or the seeder's console line for demo seeding); only the
 * BCrypt hash of the canonical dash-free upper-case form is ever stored, and
 * it is never logged by this class.
 */
public final class RecoveryCodeGenerator {
    private static final char[] ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ234567890".toCharArray();
    private static final SecureRandom RANDOM = new SecureRandom();

    private RecoveryCodeGenerator() {
    }

    public static String generate() {
        StringBuilder raw = new StringBuilder(15);
        for (int i = 0; i < 15; i += 1) {
            raw.append(ALPHABET[RANDOM.nextInt(ALPHABET.length)]);
        }
        return raw.substring(0, 5) + "-" + raw.substring(5, 10) + "-" + raw.substring(10, 15);
    }
}