package bd.zenclods;

import jakarta.persistence.*;
import org.springframework.data.jpa.repository.JpaRepository;

@Entity
class Account {
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  Long id;

  String name, email, passwordHash, nidDigest, nidTail;
  String userRole = "CITIZEN", nidStatus = "MISSING";
  int revision;
}

interface Accounts extends JpaRepository<Account, Long> {
  Account findByEmail(String email);

  Account findByNidDigest(String digest);
}
