package com.xebia.userservice;

import com.xebia.userservice.model.SupportSettings;
import com.xebia.userservice.model.User;
import com.xebia.userservice.repository.SupportSettingsRepository;
import com.xebia.userservice.repository.UserRepository;
import com.xebia.userservice.security.RecoveryCodeGenerator;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Locale;

/**
 * Out-of-the-box demo seeding — a fresh clone can log in immediately.
 *
 * Seeds all six default accounts with BCrypt-hashed passwords (env
 * overridable) on an empty database, and BACKFILLS passwordHash for any
 * existing seeded account that still has a null hash from the old seeder.
 * Already-provisioned passwords are never reset.
 *
 * Seeded demo accounts always get mustChangePassword=false + tokenVersion=0
 * so Quick Access one-click login keeps working. The default support-contact
 * record (Login page "Forgot Password" screen) is seeded here too when absent.
 */
@Component
public class DataSeeder implements CommandLineRunner {

    private record Seed(String name, String email, String role, String department, String avatar, String password) {}

    private final UserRepository userRepository;
    private final SupportSettingsRepository supportSettingsRepository;
    private final PasswordEncoder passwordEncoder;
    private final String adminPassword;
    private final String trainerPassword;
    private final String studentPassword;
    private final String supportEmail;

    public DataSeeder(
            UserRepository userRepository,
            SupportSettingsRepository supportSettingsRepository,
            PasswordEncoder passwordEncoder,
            @Value("${lms.seed.admin-password:Admin@123456}") String adminPassword,
            @Value("${lms.seed.trainer-password:Trainer@123456}") String trainerPassword,
            @Value("${lms.seed.student-password:Student@123456}") String studentPassword,
            @Value("${lms.support.email:admin@xebia.com}") String supportEmail) {
        this.userRepository = userRepository;
        this.supportSettingsRepository = supportSettingsRepository;
        this.passwordEncoder = passwordEncoder;
        this.adminPassword = adminPassword;
        this.trainerPassword = trainerPassword;
        this.studentPassword = studentPassword;
        this.supportEmail = supportEmail;
    }

    @Override
    public void run(String... args) {
        List<Seed> seeds = List.of(
                new Seed("Admin", "admin@xebia.com", "admin", "Administration", null, adminPassword),
                new Seed("Manish", "manish@xebia.com", "teacher", "Engineering",
                        "https://i.pravatar.cc/150?u=manish", trainerPassword),
                new Seed("Mritunjai", "mritunjai@xebia.com", "teacher", "Engineering",
                        "https://i.pravatar.cc/150?u=mritunjai", trainerPassword),
                new Seed("Vijay", "vijay@xebia.com", "student", "Computer Science",
                        "https://i.pravatar.cc/150?u=vijay", studentPassword),
                new Seed("Abhijeet", "abhijeet@xebia.com", "student", "Computer Science",
                        "https://i.pravatar.cc/150?u=abhijeet", studentPassword),
                new Seed("Vinit", "vinit@xebia.com", "student", "Computer Science",
                        "https://i.pravatar.cc/150?u=vinit", studentPassword)
        );

        int created = 0;
        int backfilled = 0;
        for (Seed seed : seeds) {
            String email = seed.email().toLowerCase(Locale.ROOT);
            User existing = userRepository.findByEmailIgnoreCase(email).orElse(null);
            if (existing == null) {
                User user = new User();
                user.setName(seed.name());
                user.setEmail(email);
                user.setRole(seed.role());
                user.setDepartment(seed.department());
                user.setAvatar(seed.avatar());
                user.setActive(true);
                user.setTokenVersion(0);
                user.setMustChangePassword(false);
                user.setPasswordHash(passwordEncoder.encode(seed.password()));
                userRepository.save(user);
                created++;
            } else {
                boolean dirty = false;
                if (existing.getPasswordHash() == null || existing.getPasswordHash().isBlank()) {
                    // Backfill legacy null hashes so old local databases can log in too.
                    existing.setPasswordHash(passwordEncoder.encode(seed.password()));
                    if (existing.getActive() == null) {
                        existing.setActive(true);
                    }
                    backfilled++;
                    dirty = true;
                }
                // Backfill the new auth columns on pre-existing rows (nullable legacy data).
                if (existing.getTokenVersion() == null) {
                    existing.setTokenVersion(0);
                    dirty = true;
                }
                if (existing.getMustChangePassword() == null) {
                    existing.setMustChangePassword(false);
                    dirty = true;
                }
                if (existing.getJustRecovered() == null) {
                    existing.setJustRecovered(false);
                    dirty = true;
                }
                if (dirty) {
                    userRepository.save(existing);
                }
                // Existing provisioned accounts are otherwise left untouched (passwords never reset).
            }
        }

        // Recovery-code self-service is ADMIN-ONLY: make sure every seeded
        // admin has a usable code. The plaintext is printed ONCE to the
        // service console (local demo convenience — `docker compose logs
        // user-service`) so the forgot-password flow works out of the box.
        // Any time later: Admin console -> Users -> Reissue Recovery Code.
        for (User user : userRepository.findAll()) {
            if ("admin".equalsIgnoreCase(user.getRole())
                    && (user.getRecoveryHash() == null || user.getRecoveryHash().isBlank())) {
                String code = RecoveryCodeGenerator.generate();
                user.setRecoveryHash(passwordEncoder.encode(
                        code.replace("-", "").toUpperCase(Locale.ROOT)));
                userRepository.save(user);
                System.out.println("DataSeeder: ADMIN recovery code for " + user.getEmail()
                        + " -> " + code + "  (demo only, shown once — reissue from the Admin console)");
            }
        }

        // Default support-contact record (Login page "Forgot Password" screen).
        if (supportSettingsRepository.findById("support").isEmpty()) {
            SupportSettings settings = new SupportSettings();
            settings.setId("support");
            settings.setSupportEmail(supportEmail);
            settings.setNote("Accounts are created and managed by the Admin. For a password reset, contact the Admin on the details below — they will verify your identity before resetting.");
            supportSettingsRepository.save(settings);
        }

        System.out.println("DataSeeder: created=" + created + ", passwordHash backfilled=" + backfilled
                + " (demo accounts ready — one-click portal login, no forced change for seeds)");
    }
}