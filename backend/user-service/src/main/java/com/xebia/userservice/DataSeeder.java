package com.xebia.userservice;

import com.xebia.userservice.model.User;
import com.xebia.userservice.service.UserService;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
public class DataSeeder implements CommandLineRunner {

    private final UserService userService;

    public DataSeeder(UserService userService) {
        this.userService = userService;
    }

    @Override
    public void run(String... args) {
        List<User> existing = userService.getAllUsers();
        if (existing.isEmpty()) {
            System.out.println("Seeding enterprise demo users...");
            List<User> demoUsers = List.of(
                createUser("Evelyn Stone",  "evelyn.stone@xebia-academy.com",  "teacher", "Software Engineering & Cloud Architecture", "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&q=80"),
                createUser("Marcus Vance",  "marcus.vance@xebia-academy.com",  "teacher", "AI & Data Engineering",                    "https://images.unsplash.com/photo-1560250097-0b93528c311a?w=150&q=80"),
                createUser("Vijay Kumar",   "vijay.kumar@xebia-student.com",   "student", "Computer Science",                         "https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=150&q=80"),
                createUser("Abhijeet Sharma","abhijeet.sharma@xebia-student.com","student","Information Technology",                  "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&q=80"),
                createUser("Vinit Patel",   "vinit.patel@xebia-student.com",   "student", "Software Engineering",                     "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&q=80")
            );
            UserService.BulkResult result = userService.createUsersBulk(demoUsers);
            System.out.println("Seeded " + result.getSuccessCount() + " users, " + result.getFailCount() + " failed");
        } else {
            System.out.println("Users already exist (" + existing.size() + "). Skipping seed.");
        }
    }

    private User createUser(String name, String email, String role, String department, String avatar) {
        User user = new User();
        user.setName(name);
        user.setEmail(email);
        user.setRole(role);
        user.setDepartment(department);
        user.setAvatar(avatar);
        return user;
    }
}
