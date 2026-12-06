package com.xebia.userservice.dto;

/**
 * Authoritative account state for one token subject.
 * Consumed by the API gateway's cached AuthStateValidator:
 * - {@code active = false}          -> reject (suspended; sessions die)
 * - {@code tokenVersion} mismatch   -> reject (password changed/reset since issue)
 * - {@code mustChangePassword=true} -> gateway allowlists only change-password,
 *   logout and state endpoints until the user sets their own password.
 */
public record AuthStateResponse(boolean active, int tokenVersion, boolean mustChangePassword) {}
