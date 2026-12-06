package com.xebia.userservice.security;

import java.security.SecureRandom;

/**
 * Server-side secure temporary password generator (Admin create / reset).
 *
 * - {@link SecureRandom} only — never {@code Math.random}.
 * - 16 characters, guaranteed upper + lower + digit + symbol, ambiguous
 *   characters (0/O, 1/l/I) excluded so passwords can be read over the phone.
 * - The plaintext exists ONLY in the API response that creates/resets the
 *   account — it is never stored (only the BCrypt hash is) and never logged.
 */
public final class PasswordGenerator {
    private static final char[] UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ".toCharArray();
    private static final char[] LOWER = "abcdefghijkmnpqrstuvwxyz".toCharArray();
    private static final char[] DIGITS = "23456789".toCharArray();
    private static final char[] SYMBOLS = "!@#$%&*".toCharArray();
    private static final SecureRandom RANDOM = new SecureRandom();

    private PasswordGenerator() {
    }

    public static String generate() {
        char[] chars = new char[16];
        chars[0] = UPPER[RANDOM.nextInt(UPPER.length)];
        chars[1] = LOWER[RANDOM.nextInt(LOWER.length)];
        chars[2] = DIGITS[RANDOM.nextInt(DIGITS.length)];
        chars[3] = SYMBOLS[RANDOM.nextInt(SYMBOLS.length)];
        char[] all = concat(UPPER, LOWER, DIGITS, SYMBOLS);
        for (int i = 4; i < chars.length; i += 1) {
            chars[i] = all[RANDOM.nextInt(all.length)];
        }
        // Fisher-Yates shuffle so the guaranteed classes are not positional.
        for (int i = chars.length - 1; i > 0; i -= 1) {
            int j = RANDOM.nextInt(i + 1);
            char tmp = chars[i];
            chars[i] = chars[j];
            chars[j] = tmp;
        }
        return new String(chars);
    }

    private static char[] concat(char[]... sets) {
        int total = 0;
        for (char[] set : sets) {
            total += set.length;
        }
        char[] all = new char[total];
        int pos = 0;
        for (char[] set : sets) {
            System.arraycopy(set, 0, all, pos, set.length);
            pos += set.length;
        }
        return all;
    }
}
